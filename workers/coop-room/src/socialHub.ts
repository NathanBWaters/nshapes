import { DurableObject } from 'cloudflare:workers';
import { CURRENT_BALANCE_ERA_ID } from '../../../src/analytics/currentBalanceEra';
import {
  SOCIAL_FRIEND_CODE_LENGTH, SOCIAL_MAX_APPEARANCE_BYTES, SOCIAL_MAX_LEADERBOARD_LIMIT,
  SOCIAL_MAX_RECORDING_BYTES, SOCIAL_REPLAY_ID_LENGTH, generateSocialCode, isValidScope,
  isValidSocialAudience, isValidSocialMetric, normalizeFriendCode, normalizeReplayId,
  sanitizeDisplayName, sanitizeFrozenAppearance, sanitizeFrozenWardrobe, sanitizePaceTrace,
  type FrozenAppearanceSnapshot, type FrozenWardrobeSnapshot, type LeaderboardResponse,
  type PaceTracePoint, type PairFriendResponse, type PatchProfileRequest, type SocialAudience,
  type SocialBuildSnapshot, type SocialFriendEntry, type SocialFriendRequestEntry,
  type SocialLeaderboardEntry, type SocialMetric, type SocialProfile, type SocialProfileWithToken,
  type SocialReplayBundle, type SocialReplayResponse, type SocialRivalSummary, type SocialRunMode,
  type SocialRunStats, type SubmitModerationReportRequest, type SubmitModerationReportResponse,
  type SubmitRunRequest, type SubmitRunResponse, type UpsertProfileRequest,
} from '../../../src/social/protocol';
import { safeDisplayNameForViewer, validateUsername, type UsernameInvalidReason } from '../../../src/social/username';
import type { CoopRoom } from './coopRoom';
import {
  FEEDBACK_MAX_NOTE_LENGTH, FEEDBACK_MAX_REPLY_LENGTH, FEEDBACK_MAX_SNAPSHOT_LENGTH,
  isValidFeedbackStatus, isValidFeedbackTargetType, isValidFeedbackVerdict,
  sanitizeFeedbackAuthorName, sanitizeFeedbackTags,
  sanitizeFeedbackTargetId, sanitizeFeedbackText, sanitizeFightContext,
  type FeedbackLedgerEntry, type FeedbackStatus, type FeedbackTagId, type FeedbackTargetType,
  type ItemFeedbackAggregate, type ItemFeedbackEntry, type ListItemFeedbackResponse,
  type ListMyFeedbackResponse, type ResolveItemFeedbackRequest, type SubmitItemFeedbackRequest,
} from '../../../src/feedback/protocol';
import { clampInt, ensureColumns, generateId, safeJsonParse, sqlAll, sqlOne, trimStr } from './shared';

export interface SocialEnv {
  COOP_ROOM: DurableObjectNamespace<CoopRoom>;
  SOCIAL_HUB: DurableObjectNamespace<SocialHub>;
  APP_BASE_URL?: string;
  FEEDBACK_ADMIN_KEY?: string;
  /** Optional Service Binding to `nshapes-clip-renderer` (preferred over public URL). */
  CLIP_RENDERER_SERVICE?: Fetcher;
  /** Shared secret passed to `nshapes-clip-renderer` via `X-Clip-Renderer-Secret`. */
  CLIP_RENDERER_SECRET?: string;
  /** Cloudflare Container or Mac Tunnel base URL for 60 FPS clip rendering. */
  CLIP_RENDERER_URL?: string;
}

type SqlRow = Record<string, SqlStorageValue>;
type ProfileCore = { player_id: string; display_name: string; has_custom_name: number; fighter: string; wardrobe_json: string | null; friend_code: string };
type ProfileRow = SqlRow & ProfileCore & { token_hash: string; created_at: number; updated_at: number };
type FriendJoinRow = SqlRow & ProfileCore & { paired_at: number };
type FriendRequestJoinRow = SqlRow & ProfileCore & { requested_at: number; direction: string };
type RunJoinRow = SqlRow & {
  replay_id: string; scope: string; mode: string; player_id: string; display_name: string;
  has_custom_name: number; player_fighter: string; friend_code: string; seed: number;
  dpm: number; clear_ms: number; biggest_hit: number; total_damage: number; matches: number;
  mistakes: number; stars: number; victory: number; floors_cleared: number | null;
  act: number | null; ascension: number | null; build_json: string; pace_trace_json: string;
  appearance_json: string | null; app_version: string | null; balance_era: string | null;
  has_recording: number; created_at: number;
};
type RunReplayJoinRow = RunJoinRow & { replay_bundle_json: string | null; replay_hash?: string | null };
type RankTupleRow = SqlRow & { dpm: number; clear_ms: number; biggest_hit: number; created_at: number };
type ItemFeedbackRow = SqlRow & {
  id: string; target_type: string; target_id: string; target_name: string; parent_id: string | null;
  player_id: string; player_code: string; author_name: string; verdict: string; tags_json: string;
  note: string; copy_snapshot: string; app_version: string; balance_era: string;
  fight_context_json: string | null; status: string; agent_reply: string | null;
  resolved_in_version: string | null; created_at: number; updated_at: number;
};
type ItemFeedbackHistoryRow = SqlRow & {
  id: string; feedback_id: string; player_id: string; target_type: string; target_id: string;
  round_num: number; verdict: string; tags_json: string; note: string; copy_snapshot: string;
  app_version: string; balance_era: string; submitted_at: number; agent_reply: string;
  resolved_in_version: string; resolved_at: number;
};
type UgcReportRow = SqlRow & {
  id: string; reporter_id: string | null; target_player_id: string | null; target_display_name: string | null;
  replay_id: string | null; scope: string | null; reason: string; details: string; status: string; created_at: number;
};

type ErrRes = { ok: false; status: number; error: string; retryAfterSec?: number };
type NameErrRes = ErrRes & { reason?: UsernameInvalidReason };
const fail = (status: number, error: string, retryAfterSec?: number): ErrRes =>
  ({ ok: false, status, error, ...(retryAfterSec ? { retryAfterSec } : {}) });

const RENAME_RATE_LIMIT_MAX = 12;
const RENAME_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RENAME_HISTORY_MAX_KEYS = 512;
const RUN_RATE_LIMIT_MAX = 60;
const RUN_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const REPORT_RATE_LIMIT_MAX = 10;
const REPORT_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const AUTH_FEEDBACK_ERR = 'Please reconnect your profile to send feedback.';
const canonicalPair = (a: string, b: string): [string, string] => (a < b ? [a, b] : [b, a]);

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

function parseStoredWardrobe(raw: string | null | undefined): FrozenWardrobeSnapshot | null {
  const parsed = safeJsonParse<unknown>(raw, null);
  return parsed && typeof parsed === 'object' ? sanitizeFrozenWardrobe(parsed) : null;
}

const parseStoredAppearance = (raw: string | null | undefined, fighter: string): FrozenAppearanceSnapshot | null =>
  raw ? sanitizeFrozenAppearance(safeJsonParse<unknown>(raw, null), fighter) : null;

function sanitizeBuild(raw: SocialBuildSnapshot | undefined): SocialBuildSnapshot {
  const weapons = Array.isArray(raw?.weapons)
    ? raw.weapons.filter(w => w && typeof w.id === 'string' && w.id.trim().length > 0).slice(0, 12).map(w => {
        const evolutionId = trimStr(w.evolutionId, 80);
        return { id: w.id.trim().slice(0, 48), level: clampInt(w.level, 1, 10), ...(evolutionId ? { evolutionId } : {}) };
      })
    : [];
  const upgrades: Record<string, number> = {};
  if (raw?.upgrades && typeof raw.upgrades === 'object') {
    for (const [k, v] of Object.entries(raw.upgrades)) {
      const tier = typeof k === 'string' && k.length <= 32 ? clampInt(v, 0, 10) : 0;
      if (tier > 0) upgrades[k] = tier;
    }
  }
  const optS = (k: keyof SocialBuildSnapshot, max: number) => {
    const v = trimStr(raw?.[k], max);
    return v ? { [k]: v } : {};
  };
  const optN = (k: keyof SocialBuildSnapshot, min: number, max: number) =>
    typeof raw?.[k] === 'number' ? { [k]: clampInt(raw[k], min, max) } : {};
  return {
    fighter: trimStr(raw?.fighter, 32) ?? 'Orange Tabby', weapons,
    ...(Object.keys(upgrades).length > 0 ? { upgrades } : {}),
    ...optS('levelId', 20), ...optS('levelName', 48), ...optS('foeName', 48), ...optS('foeIcon', 64),
    ...optN('stars', 0, 25), ...optN('ascension', 0, 20), ...optS('mutatorId', 40), ...optS('mutatorName', 48),
    ...optS('dailyDate', 16), ...optN('floorsCleared', 0, 200), ...optN('act', 1, 20),
  };
}

function sanitizeStats(raw: SocialRunStats | undefined): SocialRunStats {
  const legacySets = (raw as { sets?: unknown } | undefined)?.sets;
  return {
    dpm: clampInt(raw?.dpm, 0, 500_000_000), clearMs: clampInt(raw?.clearMs, 0, 3_600_000),
    biggestHit: clampInt(raw?.biggestHit, 0, 500_000_000), totalDamage: clampInt(raw?.totalDamage, 0, 5_000_000_000),
    matches: clampInt(raw?.matches ?? legacySets, 0, 5_000), mistakes: clampInt(raw?.mistakes, 0, 5_000),
    stars: clampInt(raw?.stars, 0, 25), victory: Boolean(raw?.victory),
    ...(typeof raw?.floorsCleared === 'number' ? { floorsCleared: clampInt(raw.floorsCleared, 0, 200) } : {}),
    ...(typeof raw?.act === 'number' ? { act: clampInt(raw.act, 1, 20) } : {}),
    ...(typeof raw?.ascension === 'number' ? { ascension: clampInt(raw.ascension, 0, 20) } : {}),
  };
}

function validateSubmittedRunSanity(
  mode: SocialRunMode, stats: SocialRunStats, seed: number, replayBundle: SubmitRunRequest['replayBundle'],
): { ok: true; replayVerified: boolean } | ErrRes {
  if (stats.victory && stats.clearMs < 500) {
    return fail(400, 'Run clear time is implausibly short.');
  }
  if (stats.totalDamage > 0 && stats.matches <= 0) {
    return fail(400, 'Run damage requires at least one matched Set.');
  }
  if (stats.totalDamage > 0 && stats.biggestHit > stats.totalDamage) {
    return fail(400, 'Biggest hit cannot exceed total damage.');
  }
  if (stats.totalDamage === 0 && (stats.biggestHit > 0 || stats.dpm > 0)) {
    return fail(400, 'Run damage metrics are inconsistent.');
  }
  if (mode === 'adventure') {
    const minutes = Math.max(stats.clearMs / 60_000, 1 / 60);
    const maxPlausibleDpm = Math.ceil((stats.totalDamage / minutes) * 2.5) + 500;
    if (stats.dpm > maxPlausibleDpm) {
      return fail(400, 'Run damage-per-minute exceeds plausible rate.');
    }
  } else if (stats.dpm > stats.totalDamage * 120 + 500) {
    return fail(400, 'Run damage-per-minute exceeds plausible rate.');
  }

  let replayVerified = false;
  if (replayBundle && typeof replayBundle === 'object' && typeof replayBundle.recordingJson === 'string' && replayBundle.recordingJson.length > 0) {
    const rec = safeJsonParse<Record<string, unknown> | null>(replayBundle.recordingJson, null);
    if (!rec || typeof rec !== 'object' || !Array.isArray(rec.actions)) {
      return fail(400, 'Replay recording bundle is malformed.');
    }
    if (typeof rec.seed === 'number' && Number.isFinite(rec.seed) && clampInt(rec.seed, 1, 0x7fffffff) !== seed) {
      return fail(400, 'Replay recording seed does not match submitted run seed.');
    }
    replayVerified = true;
  }
  return { ok: true, replayVerified };
}

function profileBase(row: ProfileCore, includeFriendCode = true) {
  const wardrobe = parseStoredWardrobe(row.wardrobe_json);
  return {
    playerId: row.player_id, displayName: safeDisplayNameForViewer(row.display_name),
    hasCustomName: row.has_custom_name === 1, fighter: row.fighter,
    ...(wardrobe ? { wardrobe } : {}), friendCode: includeFriendCode ? row.friend_code : '',
  };
}

const rowToProfile = (row: ProfileRow): SocialProfile => ({ ...profileBase(row, true), createdAt: row.created_at, updatedAt: row.updated_at });
const toFriendEntry = (row: ProfileCore, pairedAt: number, includeCode = true): SocialFriendEntry => ({ ...profileBase(row, includeCode), pairedAt });

function rowToRunBase(row: RunJoinRow, includeFriendCode: boolean) {
  const build = safeJsonParse<SocialBuildSnapshot>(row.build_json, { fighter: row.player_fighter || 'Orange Tabby', weapons: [] });
  const fighter = build.fighter || row.player_fighter || 'Orange Tabby';
  return {
    replayId: row.replay_id, scope: row.scope, mode: (row.mode === 'summit' ? 'summit' : 'adventure') as SocialRunMode,
    playerId: row.player_id, displayName: safeDisplayNameForViewer(row.display_name), hasCustomName: row.has_custom_name === 1,
    fighter, appearance: parseStoredAppearance(row.appearance_json, fighter), friendCode: includeFriendCode ? row.friend_code : '', seed: row.seed,
    stats: {
      dpm: row.dpm, clearMs: row.clear_ms, biggestHit: row.biggest_hit, totalDamage: row.total_damage,
      matches: row.matches, mistakes: row.mistakes, stars: row.stars, victory: row.victory === 1,
      ...(row.floors_cleared !== null ? { floorsCleared: row.floors_cleared } : {}),
      ...(row.act !== null ? { act: row.act } : {}),
      ...(row.ascension !== null ? { ascension: row.ascension } : {}),
    },
    build, paceTrace: safeJsonParse<PaceTracePoint[]>(row.pace_trace_json, []), hasRecording: row.has_recording === 1,
    createdAt: row.created_at, ...(row.app_version ? { appVersion: row.app_version } : {}), ...(row.balance_era ? { balanceEra: row.balance_era } : {}),
  };
}

const rowToLeaderboardEntry = (
  row: RunJoinRow, rank: number, viewerId: string | null, friendSet: ReadonlySet<string>,
): SocialLeaderboardEntry => {
  const isSelf = viewerId !== null && row.player_id === viewerId;
  const isFriend = viewerId !== null && friendSet.has(row.player_id);
  return {
    rank,
    ...rowToRunBase(row, isSelf || isFriend),
    isSelf,
    isFriend,
  };
};

const rowToHistoryEntry = (row: ItemFeedbackHistoryRow): FeedbackLedgerEntry => ({
  id: row.id, round: row.round_num, verdict: isValidFeedbackVerdict(row.verdict) ? row.verdict : 'ok',
  tags: sanitizeFeedbackTags(safeJsonParse<unknown>(row.tags_json, [])), note: row.note || '',
  copySnapshot: row.copy_snapshot || '', appVersion: row.app_version || '', balanceEra: row.balance_era || '',
  submittedAt: row.submitted_at, agentReply: row.agent_reply || '',
  resolvedInVersion: row.resolved_in_version || '', resolvedAt: row.resolved_at,
});

function rowToItemFeedback(row: ItemFeedbackRow, history?: FeedbackLedgerEntry[]): ItemFeedbackEntry {
  const fightContext = sanitizeFightContext(safeJsonParse<unknown>(row.fight_context_json, undefined));
  return {
    id: row.id, targetType: isValidFeedbackTargetType(row.target_type) ? row.target_type : 'weapon',
    targetId: row.target_id, targetName: row.target_name || row.target_id,
    ...(row.parent_id ? { parentId: row.parent_id } : {}),
    playerId: row.player_id, playerCode: row.player_code, authorName: row.author_name || 'Player',
    verdict: isValidFeedbackVerdict(row.verdict) ? row.verdict : 'ok',
    tags: sanitizeFeedbackTags(safeJsonParse<unknown>(row.tags_json, [])),
    note: row.note || '', copySnapshot: row.copy_snapshot || '', appVersion: row.app_version || '', balanceEra: row.balance_era || '',
    ...(fightContext ? { fightContext } : {}), status: isValidFeedbackStatus(row.status) ? row.status : 'open',
    ...(row.agent_reply ? { agentReply: row.agent_reply } : {}),
    ...(row.resolved_in_version ? { resolvedInVersion: row.resolved_in_version } : {}),
    ...(history && history.length > 0 ? { history } : {}), createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

function serializeReplayBundle(raw: SubmitRunRequest['replayBundle']): string | null {
  if (!raw || typeof raw !== 'object' || typeof raw.recordingJson !== 'string' || !raw.recordingJson.length) return null;
  const bundle: SocialReplayBundle = {
    recordingJson: raw.recordingJson,
    ...(typeof raw.saveSnapshotJson === 'string' ? { saveSnapshotJson: raw.saveSnapshotJson } : {}),
    ...(typeof raw.levelSnapshotJson === 'string' ? { levelSnapshotJson: raw.levelSnapshotJson } : {}),
  };
  const s = JSON.stringify(bundle);
  return s.length <= SOCIAL_MAX_RECORDING_BYTES ? s : null;
}

function serializeAppearance(raw: SubmitRunRequest['appearance'], fighter: string): string | null {
  const clean = sanitizeFrozenAppearance(raw, fighter);
  if (!clean) return null;
  const full = JSON.stringify(clean);
  if (full.length <= SOCIAL_MAX_APPEARANCE_BYTES) return full;
  const compact: FrozenAppearanceSnapshot = {
    v: 1, fighter: clean.fighter, ...(clean.rigId ? { rigId: clean.rigId } : {}), wardrobe: clean.wardrobe,
  };
  const s = JSON.stringify(compact);
  return s.length <= SOCIAL_MAX_APPEARANCE_BYTES ? s : null;
}

function orderClauseForMetric(metric: SocialMetric, alias = 'r.'): string {
  return metric === 'fastest'
    ? `${alias}clear_ms ASC, ${alias}dpm DESC, ${alias}created_at ASC`
    : metric === 'biggest_hit'
      ? `${alias}biggest_hit DESC, ${alias}dpm DESC, ${alias}created_at ASC`
      : `${alias}dpm DESC, ${alias}clear_ms ASC, ${alias}created_at ASC`;
}

export class SocialHub extends DurableObject<SocialEnv> {
  private renameHistory = new Map<string, number[]>();
  private get sql(): SqlStorage { return this.ctx.storage.sql; }

  constructor(ctx: DurableObjectState, env: SocialEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.initSchema(); });
  }

  private checkRenameRateLimit(playerId: string, now: number): boolean {
    const cutoff = now - RENAME_RATE_LIMIT_WINDOW_MS;
    const prev = (this.renameHistory.get(playerId) ?? []).filter(t => t > cutoff);
    if (prev.length >= RENAME_RATE_LIMIT_MAX) {
      this.renameHistory.set(playerId, prev);
      return false;
    }
    prev.push(now);
    this.renameHistory.delete(playerId);
    this.renameHistory.set(playerId, prev);
    if (this.renameHistory.size > RENAME_HISTORY_MAX_KEYS) {
      for (const [k, list] of this.renameHistory) {
        if (list.every(t => t <= cutoff)) this.renameHistory.delete(k);
        if (this.renameHistory.size <= RENAME_HISTORY_MAX_KEYS) break;
      }
      while (this.renameHistory.size > RENAME_HISTORY_MAX_KEYS) {
        const oldest = this.renameHistory.keys().next().value;
        if (oldest === undefined) break;
        this.renameHistory.delete(oldest);
      }
    }
    return true;
  }

  private initSchema(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        player_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, display_name TEXT NOT NULL,
        has_custom_name INTEGER NOT NULL DEFAULT 0, fighter TEXT NOT NULL, wardrobe_json TEXT,
        friend_code TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_profiles_friend_code ON profiles(friend_code);
      CREATE TABLE IF NOT EXISTS friendships (
        player_a TEXT NOT NULL, player_b TEXT NOT NULL, paired_at INTEGER NOT NULL, PRIMARY KEY (player_a, player_b)
      );
      CREATE INDEX IF NOT EXISTS idx_friendships_a ON friendships(player_a);
      CREATE INDEX IF NOT EXISTS idx_friendships_b ON friendships(player_b);
      CREATE TABLE IF NOT EXISTS friend_requests (
        requester_id TEXT NOT NULL, target_id TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (requester_id, target_id)
      );
      CREATE INDEX IF NOT EXISTS idx_friend_requests_target ON friend_requests(target_id, created_at DESC);
      CREATE TABLE IF NOT EXISTS blocks (
        blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL, blocked_at INTEGER NOT NULL,
        PRIMARY KEY (blocker_id, blocked_id)
      );
      CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON blocks(blocked_id);
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket_key TEXT NOT NULL, ts INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_rate_limits_key_ts ON rate_limits(bucket_key, ts);
      CREATE TABLE IF NOT EXISTS ugc_reports (
        id TEXT PRIMARY KEY, reporter_id TEXT, reporter_ip_hash TEXT, target_player_id TEXT,
        target_display_name TEXT, replay_id TEXT, scope TEXT, reason TEXT NOT NULL, details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_ugc_reports_created ON ugc_reports(created_at DESC);
      CREATE TABLE IF NOT EXISTS runs (
        replay_id TEXT PRIMARY KEY, scope TEXT NOT NULL, mode TEXT NOT NULL, player_id TEXT NOT NULL,
        seed INTEGER NOT NULL, dpm INTEGER NOT NULL, clear_ms INTEGER NOT NULL, biggest_hit INTEGER NOT NULL,
        total_damage INTEGER NOT NULL, matches INTEGER NOT NULL, mistakes INTEGER NOT NULL, stars INTEGER NOT NULL,
        victory INTEGER NOT NULL, floors_cleared INTEGER, act INTEGER, ascension INTEGER,
        build_json TEXT NOT NULL, pace_trace_json TEXT NOT NULL, appearance_json TEXT, client_run_id TEXT,
        app_version TEXT, balance_era TEXT, replay_bundle_json TEXT, has_recording INTEGER NOT NULL, created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_runs_scope_dpm ON runs(scope, dpm DESC, clear_ms ASC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_fastest ON runs(scope, victory, clear_ms ASC, dpm DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_hit ON runs(scope, biggest_hit DESC, dpm DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_player ON runs(scope, player_id);
      CREATE TABLE IF NOT EXISTS item_feedback (
        id TEXT PRIMARY KEY, target_type TEXT NOT NULL, target_id TEXT NOT NULL, target_name TEXT NOT NULL,
        parent_id TEXT, player_id TEXT NOT NULL, player_code TEXT NOT NULL, author_name TEXT NOT NULL,
        verdict TEXT NOT NULL, tags_json TEXT NOT NULL, note TEXT NOT NULL, copy_snapshot TEXT NOT NULL,
        app_version TEXT NOT NULL, balance_era TEXT NOT NULL, fight_context_json TEXT,
        status TEXT NOT NULL DEFAULT 'open', agent_reply TEXT, resolved_in_version TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(player_id, target_type, target_id)
      );
      CREATE INDEX IF NOT EXISTS idx_feedback_status_updated ON item_feedback(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_target ON item_feedback(target_type, target_id);
      CREATE INDEX IF NOT EXISTS idx_feedback_player ON item_feedback(player_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_verdict ON item_feedback(verdict, status);
      CREATE TABLE IF NOT EXISTS item_feedback_history (
        id TEXT PRIMARY KEY, feedback_id TEXT NOT NULL, player_id TEXT NOT NULL, target_type TEXT NOT NULL,
        target_id TEXT NOT NULL, round_num INTEGER NOT NULL, verdict TEXT NOT NULL, tags_json TEXT NOT NULL,
        note TEXT NOT NULL, copy_snapshot TEXT NOT NULL, app_version TEXT NOT NULL, balance_era TEXT NOT NULL,
        submitted_at INTEGER NOT NULL, agent_reply TEXT NOT NULL, resolved_in_version TEXT NOT NULL, resolved_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_feedback_history_feedback ON item_feedback_history(feedback_id, round_num ASC);
      CREATE INDEX IF NOT EXISTS idx_feedback_history_target ON item_feedback_history(target_type, target_id, resolved_at DESC);
    `);
    ensureColumns(this.sql, 'profiles', [['has_custom_name', 'INTEGER NOT NULL DEFAULT 0'], ['wardrobe_json', 'TEXT']]);
    ensureColumns(this.sql, 'runs', [
      ['appearance_json', 'TEXT'], ['client_run_id', 'TEXT'], ['app_version', 'TEXT'],
      ['balance_era', 'TEXT'], ['replay_hash', 'TEXT'], ['replay_verified', 'INTEGER NOT NULL DEFAULT 0'],
    ]);
    this.sql.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_token_hash ON profiles(token_hash);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_player_client ON runs(player_id, client_run_id) WHERE client_run_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_runs_scope_era_player ON runs(scope, balance_era, player_id);
    `);
  }

  private async authenticate(token: string | null | undefined): Promise<ProfileRow | null> {
    if (!token || typeof token !== 'string' || token.trim().length < 8) return null;
    return sqlOne<ProfileRow>(this.sql, `SELECT * FROM profiles WHERE token_hash = ? LIMIT 1`, await sha256Hex(token.trim()));
  }

  private verifyAdminKey(adminKey: string | null | undefined): ErrRes | null {
    const expectedKey = (this.env.FEEDBACK_ADMIN_KEY || '').trim();
    if (!expectedKey) return fail(503, 'Admin controls are currently unavailable.');
    const provided = (adminKey || '').trim();
    if (!provided || !constantTimeEqual(provided, expectedKey)) {
      return fail(401, 'Admin sign-in failed — check your key and try again.');
    }
    return null;
  }

  async authenticateToken(bearerToken?: string | null): Promise<{ ok: true; playerId: string } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    return authed ? { ok: true, playerId: authed.player_id } : fail(401, 'Authentication required.');
  }

  /** Durable SQLite sliding-window rate limiter shared across Worker isolates. */
  async checkDurableRateLimit(
    bucketKey: string, maxPerWindow: number, windowMs: number, now = Date.now(),
  ): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
    const cutoff = now - windowMs;
    this.sql.exec(`DELETE FROM rate_limits WHERE bucket_key = ? AND ts <= ?`, bucketKey, cutoff);
    const rows = sqlAll<{ ts: number }>(
      this.sql,
      `SELECT ts FROM rate_limits WHERE bucket_key = ? AND ts > ? ORDER BY ts ASC`,
      bucketKey, cutoff,
    );
    if (rows.length >= maxPerWindow) {
      const oldest = Number(rows[0]?.ts) || now;
      return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(Math.max(1000, oldest + windowMs - now) / 1000)) };
    }
    this.sql.exec(`INSERT INTO rate_limits (bucket_key, ts) VALUES (?, ?)`, bucketKey, now);
    return { allowed: true, remaining: Math.max(0, maxPerWindow - rows.length - 1), retryAfterSec: 0 };
  }

  /** Verifies that a client-submitted replay payload matches the stored SocialHub replay for `replayId`. */
  async verifyStoredReplayBundle(
    rawReplayId: string, recordingJson: string, saveSnapshotJson?: string,
  ): Promise<{ ok: true; matchedStored: boolean } | ErrRes> {
    const replayId = normalizeReplayId(rawReplayId);
    if (!replayId) return { ok: true, matchedStored: false };
    const row = sqlOne<{ replay_bundle_json: string | null }>(
      this.sql, `SELECT replay_bundle_json FROM runs WHERE replay_id = ? LIMIT 1`, replayId,
    );
    if (!row || !row.replay_bundle_json) return { ok: true, matchedStored: false };
    const stored = safeJsonParse<SocialReplayBundle | null>(row.replay_bundle_json, null);
    if (!stored?.recordingJson) return { ok: true, matchedStored: false };
    if (stored.recordingJson !== recordingJson) {
      return fail(403, 'Submitted replay bundle does not match the stored replay.');
    }
    if (stored.saveSnapshotJson && saveSnapshotJson && stored.saveSnapshotJson !== saveSnapshotJson) {
      return fail(403, 'Submitted replay save snapshot does not match the stored replay.');
    }
    return { ok: true, matchedStored: true };
  }

  private allocateUniqueCode(len: number, table: 'profiles' | 'runs', col: 'friend_code' | 'replay_id', label: string): string {
    for (let i = 0; i < 24; i++) {
      const code = generateSocialCode(len);
      if (!sqlOne(this.sql, `SELECT ${col} FROM ${table} WHERE ${col} = ? LIMIT 1`, code)) return code;
    }
    throw new Error(`Could not create a fresh ${label} right now — please try again.`);
  }

  private getFriendIdSet(playerId: string): Set<string> {
    const rows = sqlAll<{ friend_id: string }>(
      this.sql,
      `SELECT CASE WHEN player_a = ? THEN player_b ELSE player_a END AS friend_id FROM friendships WHERE player_a = ? OR player_b = ?`,
      playerId, playerId, playerId,
    );
    return new Set(rows.map(r => r.friend_id));
  }

  private isBlockedEitherWay(playerA: string, playerB: string): boolean {
    return Boolean(sqlOne(
      this.sql,
      `SELECT 1 AS hit FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`,
      playerA, playerB, playerB, playerA,
    ));
  }

  private getRunByReplayId(replayId: string): RunReplayJoinRow | null {
    return sqlOne<RunReplayJoinRow>(
      this.sql,
      `SELECT r.*, p.display_name, p.has_custom_name, p.fighter AS player_fighter, p.friend_code
       FROM runs r INNER JOIN profiles p ON p.player_id = r.player_id WHERE r.replay_id = ? LIMIT 1`,
      replayId,
    );
  }

  private buildRunWhereClause(
    scope: string, metric: SocialMetric, balanceEra: string | null, playerIdsFilter: readonly string[] | null, alias = 'r.',
  ): { clause: string; params: SqlStorageValue[] } | null {
    const where: string[] = [`${alias}scope = ?`];
    const params: SqlStorageValue[] = [scope];
    if (balanceEra) {
      where.push(`${alias}balance_era = ?`);
      params.push(balanceEra);
    }
    if (metric === 'fastest') where.push(`${alias}victory = 1 AND ${alias}clear_ms > 0`);
    if (playerIdsFilter !== null) {
      if (playerIdsFilter.length === 0) return null;
      where.push(`${alias}player_id IN (${playerIdsFilter.map(() => '?').join(', ')})`);
      params.push(...playerIdsFilter);
    }
    return { clause: where.join(' AND '), params };
  }

  /** Lightweight SQL-only rank computation (zero build_json/pace_trace_json/appearance_json loaded into V8 heap). */
  private computePlayerRank(
    scope: string, metric: SocialMetric, balanceEra: string | null, playerId: string, playerIdsFilter: readonly string[] | null,
  ): number | null {
    if (playerIdsFilter !== null && !playerIdsFilter.includes(playerId)) return null;
    const orderBare = orderClauseForMetric(metric, '');
    const selfWhere = this.buildRunWhereClause(scope, metric, balanceEra, [playerId], '');
    if (!selfWhere) return null;
    const bestSelf = sqlOne<RankTupleRow>(
      this.sql,
      `SELECT dpm, clear_ms, biggest_hit, created_at FROM runs WHERE ${selfWhere.clause} ORDER BY ${orderBare} LIMIT 1`,
      ...selfWhere.params,
    );
    if (!bestSelf) return null;

    const allWhere = this.buildRunWhereClause(scope, metric, balanceEra, playerIdsFilter, '');
    if (!allWhere) return null;

    let betterExpr: string;
    let cmpParams: SqlStorageValue[];
    if (metric === 'fastest') {
      betterExpr = '(clear_ms < ? OR (clear_ms = ? AND dpm > ?) OR (clear_ms = ? AND dpm = ? AND created_at < ?))';
      cmpParams = [bestSelf.clear_ms, bestSelf.clear_ms, bestSelf.dpm, bestSelf.clear_ms, bestSelf.dpm, bestSelf.created_at];
    } else if (metric === 'biggest_hit') {
      betterExpr = '(biggest_hit > ? OR (biggest_hit = ? AND dpm > ?) OR (biggest_hit = ? AND dpm = ? AND created_at < ?))';
      cmpParams = [bestSelf.biggest_hit, bestSelf.biggest_hit, bestSelf.dpm, bestSelf.biggest_hit, bestSelf.dpm, bestSelf.created_at];
    } else {
      betterExpr = '(dpm > ? OR (dpm = ? AND clear_ms < ?) OR (dpm = ? AND clear_ms = ? AND created_at < ?))';
      cmpParams = [bestSelf.dpm, bestSelf.dpm, bestSelf.clear_ms, bestSelf.dpm, bestSelf.clear_ms, bestSelf.created_at];
    }

    const row = sqlOne<{ better_count: number }>(
      this.sql,
      `WITH best_per_player AS (
        SELECT player_id, dpm, clear_ms, biggest_hit, created_at,
               ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY ${orderBare}) AS rn
        FROM runs WHERE ${allWhere.clause}
      ) SELECT COUNT(*) AS better_count FROM best_per_player WHERE rn = 1 AND player_id != ? AND ${betterExpr}`,
      ...allWhere.params, playerId, ...cmpParams,
    );
    return (Number(row?.better_count) || 0) + 1;
  }

  private countRankedPlayers(
    scope: string, metric: SocialMetric, balanceEra: string | null, playerIdsFilter: readonly string[] | null,
  ): number {
    const cond = this.buildRunWhereClause(scope, metric, balanceEra, playerIdsFilter, '');
    if (!cond) return 0;
    const row = sqlOne<{ cnt: number }>(
      this.sql,
      `SELECT COUNT(DISTINCT player_id) AS cnt FROM runs WHERE ${cond.clause}`,
      ...cond.params,
    );
    return Number(row?.cnt) || 0;
  }

  /** Bounded SQL window query that only hydrates JSON columns for the `<= limit` returned rows. */
  private queryTopRankedRows(
    scope: string, metric: SocialMetric, balanceEra: string | null, playerIdsFilter: readonly string[] | null,
    limit: number, offset = 0,
  ): RunJoinRow[] {
    const cond = this.buildRunWhereClause(scope, metric, balanceEra, playerIdsFilter, '');
    if (!cond) return [];
    const orderBare = orderClauseForMetric(metric, '');
    const orderJoined = orderClauseForMetric(metric, 'r.');
    return sqlAll<RunJoinRow>(
      this.sql,
      `WITH best_per_player AS (
        SELECT replay_id, dpm, clear_ms, biggest_hit, created_at,
               ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY ${orderBare}) AS rn
        FROM runs WHERE ${cond.clause}
      ), top_ids AS (
        SELECT replay_id FROM best_per_player WHERE rn = 1 ORDER BY ${orderBare} LIMIT ? OFFSET ?
      )
      SELECT r.replay_id, r.scope, r.mode, r.player_id, p.display_name, p.has_custom_name,
             p.fighter AS player_fighter, p.friend_code, r.seed, r.dpm, r.clear_ms, r.biggest_hit,
             r.total_damage, r.matches, r.mistakes, r.stars, r.victory, r.floors_cleared, r.act,
             r.ascension, r.build_json, r.pace_trace_json, r.appearance_json, r.app_version,
             r.balance_era, r.has_recording, r.created_at
      FROM top_ids t
      INNER JOIN runs r ON r.replay_id = t.replay_id
      INNER JOIN profiles p ON p.player_id = r.player_id
      ORDER BY ${orderJoined}`,
      ...cond.params, Math.max(1, limit), Math.max(0, offset),
    );
  }

  private applyProfileUpdate(
    authed: ProfileRow,
    opts: { renameRaw: string | null; fighter: string; wardrobe: FrozenWardrobeSnapshot | null | undefined; now: number },
  ): { ok: true; profile: SocialProfile } | NameErrRes {
    let nextName = authed.display_name;
    let nextHasCustom = authed.has_custom_name === 1;
    if (opts.renameRaw !== null) {
      const v = validateUsername(opts.renameRaw);
      if (!v.ok) return { ok: false, status: 400, error: v.message, reason: v.reason };
      if (v.normalized !== authed.display_name && !this.checkRenameRateLimit(authed.player_id, opts.now)) {
        return fail(429, 'Too many username changes. Please wait a few minutes.');
      }
      nextName = v.normalized;
      nextHasCustom = true;
    }
    const nextWardrobeJson = opts.wardrobe !== undefined
      ? (opts.wardrobe ? JSON.stringify(sanitizeFrozenWardrobe(opts.wardrobe)) : null)
      : authed.wardrobe_json;
    this.sql.exec(
      `UPDATE profiles SET display_name = ?, has_custom_name = ?, fighter = ?, wardrobe_json = ?, updated_at = ? WHERE player_id = ?`,
      nextName, nextHasCustom ? 1 : 0, opts.fighter, nextWardrobeJson, opts.now, authed.player_id,
    );
    const wardrobe = parseStoredWardrobe(nextWardrobeJson);
    return {
      ok: true,
      profile: {
        playerId: authed.player_id, displayName: nextName, hasCustomName: nextHasCustom, fighter: opts.fighter,
        ...(wardrobe ? { wardrobe } : {}), friendCode: authed.friend_code, createdAt: authed.created_at, updatedAt: opts.now,
      },
    };
  }

  async getProfile(bearerToken?: string | null): Promise<{ ok: true; profile: SocialProfile } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    return authed ? { ok: true, profile: rowToProfile(authed) } : fail(401, 'Your session expired — please reconnect and try again.');
  }

  async upsertProfile(
    req: UpsertProfileRequest, bearerToken?: string | null,
  ): Promise<{ ok: true; profile: SocialProfileWithToken | SocialProfile; created: boolean } | NameErrRes> {
    const fighter = trimStr(req.fighter, 32) ?? 'Orange Tabby';
    const now = Date.now();
    const hasTokenHeader = typeof bearerToken === 'string' && bearerToken.trim().length > 0;
    const authed = hasTokenHeader ? await this.authenticate(bearerToken) : null;
    if (hasTokenHeader && !authed) return fail(401, 'Your session expired — please reconnect and try again.');

    if (authed) {
      const requestedRaw = typeof req.displayName === 'string' ? req.displayName : '';
      const wantsCustom = req.hasCustomName === true || requestedRaw.trim() !== authed.display_name;
      const res = this.applyProfileUpdate(authed, { renameRaw: wantsCustom ? requestedRaw : null, fighter, wardrobe: req.wardrobe, now });
      return res.ok ? { ok: true, created: false, profile: res.profile } : res;
    }

    let initialName: string;
    let initialHasCustom = false;
    if (req.hasCustomName === true) {
      const v = validateUsername(typeof req.displayName === 'string' ? req.displayName : '');
      if (!v.ok) return { ok: false, status: 400, error: v.message, reason: v.reason };
      initialName = v.normalized;
      initialHasCustom = true;
    } else {
      initialName = safeDisplayNameForViewer(sanitizeDisplayName(req.displayName));
    }
    const wardrobeObj = req.wardrobe ? sanitizeFrozenWardrobe(req.wardrobe) : null;
    const playerId = generateId();
    const token = `${generateId()}_${generateId()}`;
    const friendCode = this.allocateUniqueCode(SOCIAL_FRIEND_CODE_LENGTH, 'profiles', 'friend_code', 'friend code');
    this.sql.exec(
      `INSERT INTO profiles (player_id, token_hash, display_name, has_custom_name, fighter, wardrobe_json, friend_code, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      playerId, await sha256Hex(token), initialName, initialHasCustom ? 1 : 0, fighter,
      wardrobeObj ? JSON.stringify(wardrobeObj) : null, friendCode, now, now,
    );
    return {
      ok: true, created: true,
      profile: {
        playerId, displayName: initialName, hasCustomName: initialHasCustom, fighter,
        ...(wardrobeObj ? { wardrobe: wardrobeObj } : {}), friendCode, createdAt: now, updatedAt: now, token,
      },
    };
  }

  async patchProfile(req: PatchProfileRequest, bearerToken?: string | null): Promise<{ ok: true; profile: SocialProfile } | NameErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    return this.applyProfileUpdate(authed, {
      renameRaw: req.displayName !== undefined ? req.displayName : null,
      fighter: trimStr(req.fighter, 32) ?? authed.fighter, wardrobe: req.wardrobe, now: Date.now(),
    });
  }

  async listFriends(bearerToken?: string | null): Promise<{ ok: true; friends: SocialFriendEntry[] } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const rows = sqlAll<FriendJoinRow>(
      this.sql,
      `SELECT p.player_id, p.display_name, p.has_custom_name, p.fighter, p.wardrobe_json, p.friend_code, f.paired_at
       FROM friendships f INNER JOIN profiles p ON p.player_id = CASE WHEN f.player_a = ? THEN f.player_b ELSE f.player_a END
       WHERE f.player_a = ? OR f.player_b = ? ORDER BY f.paired_at DESC`,
      authed.player_id, authed.player_id, authed.player_id,
    );
    return { ok: true, friends: rows.map(r => toFriendEntry(r, r.paired_at, true)) };
  }

  async listFriendRequests(bearerToken?: string | null): Promise<{ ok: true; requests: SocialFriendRequestEntry[] } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const rows = sqlAll<FriendRequestJoinRow>(
      this.sql,
      `SELECT p.player_id, p.display_name, p.has_custom_name, p.fighter, p.wardrobe_json, p.friend_code,
              fr.created_at AS requested_at,
              CASE WHEN fr.target_id = ? THEN 'incoming' ELSE 'outgoing' END AS direction
       FROM friend_requests fr
       INNER JOIN profiles p ON p.player_id = CASE WHEN fr.target_id = ? THEN fr.requester_id ELSE fr.target_id END
       WHERE fr.target_id = ? OR fr.requester_id = ?
       ORDER BY fr.created_at DESC LIMIT 100`,
      authed.player_id, authed.player_id, authed.player_id, authed.player_id,
    );
    return {
      ok: true,
      requests: rows.map(r => {
        const wardrobe = parseStoredWardrobe(r.wardrobe_json);
        return {
          playerId: r.player_id,
          displayName: safeDisplayNameForViewer(r.display_name),
          hasCustomName: r.has_custom_name === 1,
          fighter: r.fighter,
          ...(wardrobe ? { wardrobe } : {}),
          requestedAt: r.requested_at,
          direction: r.direction === 'incoming' ? 'incoming' : 'outgoing',
        };
      }),
    };
  }

  /**
   * Consent-based mutual friend pairing:
   * - Rejects if either user has blocked the other.
   * - If already friends -> 200 `{ alreadyFriends: true, status: 'friends' }`.
   * - If target already sent a pending request to caller -> mutual consent achieved; upgrades to `friendships` (201).
   * - Otherwise records a pending request awaiting target's consent (202 `{ pending: true, status: 'pending' }`).
   */
  async pairFriend(
    rawFriendCode: string, bearerToken?: string | null,
  ): Promise<{ ok: true; status: number; data: PairFriendResponse } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const code = normalizeFriendCode(rawFriendCode);
    if (!code) return fail(400, 'Please enter a valid 6-character Friend Code.');
    const target = sqlOne<ProfileRow>(this.sql, `SELECT * FROM profiles WHERE friend_code = ? LIMIT 1`, code);
    if (!target) return fail(404, 'No player found with that friend code.');
    if (target.player_id === authed.player_id) return fail(400, 'You cannot add your own friend code.');
    if (this.isBlockedEitherWay(authed.player_id, target.player_id)) {
      return fail(403, 'Unable to add this player as a friend.');
    }
    const [a, b] = canonicalPair(authed.player_id, target.player_id);
    const existing = sqlOne<{ paired_at: number }>(this.sql, `SELECT paired_at FROM friendships WHERE player_a = ? AND player_b = ? LIMIT 1`, a, b);
    if (existing) {
      return { ok: true, status: 200, data: { alreadyFriends: true, status: 'friends', friend: toFriendEntry(target, existing.paired_at, true) } };
    }
    const now = Date.now();
    const reverseReq = sqlOne<{ created_at: number }>(
      this.sql, `SELECT created_at FROM friend_requests WHERE requester_id = ? AND target_id = ? LIMIT 1`, target.player_id, authed.player_id,
    );
    if (reverseReq) {
      this.sql.exec(`DELETE FROM friend_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)`, target.player_id, authed.player_id, authed.player_id, target.player_id);
      this.sql.exec(`INSERT INTO friendships (player_a, player_b, paired_at) VALUES (?, ?, ?)`, a, b, now);
      return { ok: true, status: 201, data: { alreadyFriends: false, status: 'friends', friend: toFriendEntry(target, now, true) } };
    }
    this.sql.exec(
      `INSERT INTO friend_requests (requester_id, target_id, created_at) VALUES (?, ?, ?)
       ON CONFLICT(requester_id, target_id) DO UPDATE SET created_at = excluded.created_at`,
      authed.player_id, target.player_id, now,
    );
    return {
      ok: true, status: 202,
      data: { alreadyFriends: false, pending: true, status: 'pending', friend: toFriendEntry(target, now, false) },
    };
  }

  async respondFriendRequest(
    requesterPlayerId: string, accept: boolean, bearerToken?: string | null,
  ): Promise<{ ok: true; accepted: boolean; friend?: SocialFriendEntry } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const cleanId = trimStr(requesterPlayerId, 80);
    if (!cleanId) return fail(400, 'Invalid friend request.');
    const reqRow = sqlOne<{ created_at: number }>(
      this.sql, `SELECT created_at FROM friend_requests WHERE requester_id = ? AND target_id = ? LIMIT 1`, cleanId, authed.player_id,
    );
    if (!reqRow) return fail(404, 'Friend request not found.');
    this.sql.exec(`DELETE FROM friend_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)`, cleanId, authed.player_id, authed.player_id, cleanId);
    if (!accept) return { ok: true, accepted: false };
    if (this.isBlockedEitherWay(authed.player_id, cleanId)) return fail(403, 'Unable to accept request from a blocked player.');
    const requester = sqlOne<ProfileRow>(this.sql, `SELECT * FROM profiles WHERE player_id = ? LIMIT 1`, cleanId);
    if (!requester) return fail(404, 'Player not found.');
    const [a, b] = canonicalPair(authed.player_id, cleanId);
    const now = Date.now();
    this.sql.exec(`INSERT OR IGNORE INTO friendships (player_a, player_b, paired_at) VALUES (?, ?, ?)`, a, b, now);
    return { ok: true, accepted: true, friend: toFriendEntry(requester, now, true) };
  }

  async removeFriend(friendPlayerId: string, bearerToken?: string | null): Promise<{ ok: true; removed: boolean } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    if (!friendPlayerId || typeof friendPlayerId !== 'string') return fail(400, 'Could not find that friend — please try again.');
    const targetId = friendPlayerId.trim();
    const [a, b] = canonicalPair(authed.player_id, targetId);
    const existed = Boolean(sqlOne(this.sql, `SELECT player_a FROM friendships WHERE player_a = ? AND player_b = ?`, a, b));
    this.sql.exec(`DELETE FROM friendships WHERE player_a = ? AND player_b = ?`, a, b);
    this.sql.exec(`DELETE FROM friend_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)`, authed.player_id, targetId, targetId, authed.player_id);
    return { ok: true, removed: existed };
  }

  async blockPlayer(targetPlayerId: string, bearerToken?: string | null): Promise<{ ok: true; blocked: true } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const cleanId = trimStr(targetPlayerId, 80);
    if (!cleanId || cleanId === authed.player_id) return fail(400, 'Invalid player to block.');
    const now = Date.now();
    this.sql.exec(`INSERT OR REPLACE INTO blocks (blocker_id, blocked_id, blocked_at) VALUES (?, ?, ?)`, authed.player_id, cleanId, now);
    const [a, b] = canonicalPair(authed.player_id, cleanId);
    this.sql.exec(`DELETE FROM friendships WHERE player_a = ? AND player_b = ?`, a, b);
    this.sql.exec(`DELETE FROM friend_requests WHERE (requester_id = ? AND target_id = ?) OR (requester_id = ? AND target_id = ?)`, authed.player_id, cleanId, cleanId, authed.player_id);
    return { ok: true, blocked: true };
  }

  async unblockPlayer(targetPlayerId: string, bearerToken?: string | null): Promise<{ ok: true; unblocked: boolean } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const cleanId = trimStr(targetPlayerId, 80);
    if (!cleanId) return fail(400, 'Invalid player ID.');
    const existed = Boolean(sqlOne(this.sql, `SELECT 1 AS hit FROM blocks WHERE blocker_id = ? AND blocked_id = ? LIMIT 1`, authed.player_id, cleanId));
    this.sql.exec(`DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?`, authed.player_id, cleanId);
    return { ok: true, unblocked: existed };
  }

  async listBlocks(bearerToken?: string | null): Promise<{ ok: true; blockedPlayerIds: string[] } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const rows = sqlAll<{ blocked_id: string }>(
      this.sql, `SELECT blocked_id FROM blocks WHERE blocker_id = ? ORDER BY blocked_at DESC LIMIT 200`, authed.player_id,
    );
    return { ok: true, blockedPlayerIds: rows.map(r => r.blocked_id) };
  }

  async submitReport(
    body: SubmitModerationReportRequest, bearerToken?: string | null, clientIp?: string | null,
  ): Promise<{ ok: true; data: SubmitModerationReportResponse } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    const ipKey = clientIp?.trim() ? await sha256Hex(clientIp.trim()) : null;
    const rateKey = authed ? `report:p:${authed.player_id}` : `report:ip:${ipKey ?? 'anon'}`;
    const rate = await this.checkDurableRateLimit(rateKey, REPORT_RATE_LIMIT_MAX, REPORT_RATE_LIMIT_WINDOW_MS);
    if (!rate.allowed) return fail(429, 'Too many reports submitted recently — please wait before submitting another.', rate.retryAfterSec);

    const targetPlayerId = trimStr(body?.targetPlayerId, 80) ?? null;
    const targetDisplayName = trimStr(body?.targetDisplayName, 64) ?? null;
    const replayId = normalizeReplayId(body?.replayId) ?? trimStr(body?.replayId, 24) ?? null;
    const scope = trimStr(body?.scope, 64) ?? null;
    const reason = trimStr(body?.reason, 64) ?? 'inappropriate_content';
    const details = trimStr(body?.details, 1000) ?? '';
    if (!targetPlayerId && !replayId && !targetDisplayName && !details) {
      return fail(400, 'Please include a player, replay code, or description for your report.');
    }
    const reportId = generateId('rep');
    this.sql.exec(
      `INSERT INTO ugc_reports (
        id, reporter_id, reporter_ip_hash, target_player_id, target_display_name, replay_id, scope, reason, details, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      reportId, authed?.player_id ?? null, ipKey, targetPlayerId, targetDisplayName, replayId, scope, reason, details, Date.now(),
    );
    return { ok: true, data: { reportId, received: true } };
  }

  async listReports(
    params: { status?: string | null; limit?: number }, adminKey?: string | null,
  ): Promise<{ ok: true; reports: Array<Record<string, unknown>> } | ErrRes> {
    const authErr = this.verifyAdminKey(adminKey);
    if (authErr) return authErr;
    const limit = clampInt(params.limit ?? 100, 1, 500);
    const status = trimStr(params.status, 24);
    const rows = status && status !== 'all'
      ? sqlAll<UgcReportRow>(this.sql, `SELECT * FROM ugc_reports WHERE status = ? ORDER BY created_at DESC LIMIT ?`, status, limit)
      : sqlAll<UgcReportRow>(this.sql, `SELECT * FROM ugc_reports ORDER BY created_at DESC LIMIT ?`, limit);
    return {
      ok: true,
      reports: rows.map(r => ({
        id: r.id, reporterId: r.reporter_id, targetPlayerId: r.target_player_id,
        targetDisplayName: r.target_display_name, replayId: r.replay_id, scope: r.scope,
        reason: r.reason, details: r.details, status: r.status, createdAt: r.created_at,
      })),
    };
  }

  async submitRun(req: SubmitRunRequest, bearerToken?: string | null): Promise<{ ok: true; data: SubmitRunResponse; deduped?: boolean } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    if (!isValidScope(req.scope)) return fail(400, 'Could not save score to that leaderboard.');

    const scope = req.scope.trim();
    const mode: SocialRunMode = req.mode === 'summit' ? 'summit' : 'adventure';
    const seed = clampInt(req.seed, 1, 0x7fffffff);
    const stats = sanitizeStats(req.stats);
    const build = sanitizeBuild(req.build);
    const balanceEra = trimStr(req.balanceEra, 24) ?? CURRENT_BALANCE_ERA_ID;
    const clientRunId = trimStr(req.clientRunId, 80) ?? null;
    const existing = clientRunId
      ? sqlOne<{ replay_id: string; balance_era: string | null }>(this.sql, `SELECT replay_id, balance_era FROM runs WHERE player_id = ? AND client_run_id = ? LIMIT 1`, authed.player_id, clientRunId)
      : null;
    const deduped = Boolean(existing);
    const effectiveEra = existing?.balance_era ?? balanceEra;
    const replayId = existing?.replay_id ?? this.allocateUniqueCode(SOCIAL_REPLAY_ID_LENGTH, 'runs', 'replay_id', 'replay id');

    if (!deduped) {
      const rate = await this.checkDurableRateLimit(`run:${authed.player_id}`, RUN_RATE_LIMIT_MAX, RUN_RATE_LIMIT_WINDOW_MS);
      if (!rate.allowed) {
        return fail(429, 'Too many runs submitted recently — please wait a moment and try again.', rate.retryAfterSec);
      }
      const sanity = validateSubmittedRunSanity(mode, stats, seed, req.replayBundle);
      if (!sanity.ok) return sanity;

      const replayBundleJson = serializeReplayBundle(req.replayBundle);
      const replayHash = replayBundleJson ? await sha256Hex(replayBundleJson) : null;
      this.sql.exec(
        `INSERT INTO runs (
          replay_id, scope, mode, player_id, seed, dpm, clear_ms, biggest_hit, total_damage, matches, mistakes,
          stars, victory, floors_cleared, act, ascension, build_json, pace_trace_json, appearance_json,
          client_run_id, app_version, balance_era, replay_bundle_json, has_recording, created_at, replay_hash, replay_verified
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        replayId, scope, mode, authed.player_id, seed,
        stats.dpm, stats.clearMs, stats.biggestHit, stats.totalDamage, stats.matches, stats.mistakes, stats.stars,
        stats.victory ? 1 : 0, stats.floorsCleared ?? null, stats.act ?? null, stats.ascension ?? null,
        JSON.stringify(build), JSON.stringify(sanitizePaceTrace(req.paceTrace)), serializeAppearance(req.appearance, build.fighter),
        clientRunId, trimStr(req.appVersion, 24) ?? null, effectiveEra,
        replayBundleJson, replayBundleJson ? 1 : 0, Date.now(), replayHash, sanity.replayVerified ? 1 : 0,
      );
    }

    const friendSet = this.getFriendIdSet(authed.player_id);
    const friendFilter = [authed.player_id, ...friendSet];
    const friendsDpmRank = this.computePlayerRank(scope, 'dpm', effectiveEra, authed.player_id, friendFilter);
    const ranks = {
      global: {
        dpm: this.computePlayerRank(scope, 'dpm', effectiveEra, authed.player_id, null),
        fastest: this.computePlayerRank(scope, 'fastest', effectiveEra, authed.player_id, null),
        biggest_hit: this.computePlayerRank(scope, 'biggest_hit', effectiveEra, authed.player_id, null),
      },
      friends: {
        dpm: friendsDpmRank,
        fastest: this.computePlayerRank(scope, 'fastest', effectiveEra, authed.player_id, friendFilter),
        biggest_hit: this.computePlayerRank(scope, 'biggest_hit', effectiveEra, authed.player_id, friendFilter),
      },
    };
    const makeRival = (row: RunJoinRow, rank: number, relation: 'challenged' | 'ahead' | 'behind'): SocialRivalSummary => {
      const entry = rowToLeaderboardEntry(row, rank, authed.player_id, friendSet);
      return { entry, relation, dpmDelta: stats.dpm - entry.stats.dpm, clearMsDelta: stats.clearMs - entry.stats.clearMs, biggestHitDelta: stats.biggestHit - entry.stats.biggestHit };
    };

    let rival: SocialRivalSummary | null = null;
    const challengedId = normalizeReplayId(req.challengedReplayId);
    if (challengedId) {
      const cRow = this.getRunByReplayId(challengedId);
      if (cRow && cRow.player_id !== authed.player_id) rival = makeRival(cRow, 1, 'challenged');
    }
    if (!rival && friendSet.size > 0 && friendsDpmRank !== null) {
      if (friendsDpmRank > 1) {
        const aheadRow = this.queryTopRankedRows(scope, 'dpm', effectiveEra, friendFilter, 1, friendsDpmRank - 2)[0];
        if (aheadRow && aheadRow.player_id !== authed.player_id) rival = makeRival(aheadRow, friendsDpmRank - 1, 'ahead');
      } else {
        const behindRow = this.queryTopRankedRows(scope, 'dpm', effectiveEra, friendFilter, 1, 1)[0];
        if (behindRow && behindRow.player_id !== authed.player_id) rival = makeRival(behindRow, 2, 'behind');
      }
    }
    return { ok: true, deduped, data: { replayId, scope, ranks, friendCount: friendSet.size, rival } };
  }

  async getLeaderboard(
    params: { scope: string; metric?: string | null; view?: string | null; limit?: number; era?: string | null }, bearerToken?: string | null,
  ): Promise<{ ok: true; data: LeaderboardResponse } | ErrRes> {
    if (!isValidScope(params.scope)) return fail(400, 'Could not load that leaderboard — try refreshing.');
    const scope = params.scope.trim();
    const metric: SocialMetric = isValidSocialMetric(params.metric) ? params.metric : 'dpm';
    const view: SocialAudience = isValidSocialAudience(params.view) ? params.view : 'global';
    const limit = clampInt(typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 25, 1, SOCIAL_MAX_LEADERBOARD_LIMIT);
    const rawEra = trimStr(params.era, 24);
    const balanceEraFilter = rawEra === 'all' ? null : (rawEra ?? CURRENT_BALANCE_ERA_ID);

    const viewerId = (await this.authenticate(bearerToken))?.player_id ?? null;
    const friendSet = viewerId ? this.getFriendIdSet(viewerId) : new Set<string>();
    if (view === 'friends' && !viewerId) {
      return {
        ok: true,
        data: { scope, metric, view, entries: [], selfEntry: null, totalCount: 0, friendCount: 0, ...(balanceEraFilter ? { balanceEra: balanceEraFilter } : {}) },
      };
    }

    const filterIds = view === 'friends' ? [viewerId!, ...friendSet] : null;
    const totalCount = this.countRankedPlayers(scope, metric, balanceEraFilter, filterIds);
    const topRows = this.queryTopRankedRows(scope, metric, balanceEraFilter, filterIds, limit, 0);
    const entries = topRows.map((row, i) => rowToLeaderboardEntry(row, i + 1, viewerId, friendSet));

    let selfEntry: SocialLeaderboardEntry | null = viewerId ? (entries.find(e => e.playerId === viewerId) ?? null) : null;
    if (viewerId && !selfEntry) {
      const selfRank = this.computePlayerRank(scope, metric, balanceEraFilter, viewerId, filterIds);
      if (selfRank !== null) {
        const selfRow = this.queryTopRankedRows(scope, metric, balanceEraFilter, [viewerId], 1, 0)[0];
        if (selfRow) selfEntry = rowToLeaderboardEntry(selfRow, selfRank, viewerId, friendSet);
      }
    }
    return {
      ok: true,
      data: {
        scope, metric, view, entries, selfEntry, totalCount, friendCount: friendSet.size,
        ...(balanceEraFilter ? { balanceEra: balanceEraFilter } : {}),
      },
    };
  }

  async getReplay(rawReplayId: string): Promise<{ ok: true; data: SocialReplayResponse } | ErrRes> {
    const replayId = normalizeReplayId(rawReplayId);
    if (!replayId) return fail(400, "That replay code doesn't look right — double-check it and try again.");
    const row = this.getRunByReplayId(replayId);
    if (!row) return fail(404, "We couldn't find that replay — it may have expired.");
    // Never broadcast private friendCode on public replay endpoints.
    return { ok: true, data: { ...rowToRunBase(row, false), replayBundle: safeJsonParse<SocialReplayBundle | null>(row.replay_bundle_json ?? null, null) } };
  }

  /** Feedback strictly requires an authenticated SocialHub bearer token — no unauthenticated playerCode auth or `code:<victim>` hijacking. */
  private async resolveFeedbackIdentity(token: string | null | undefined) {
    const profile = await this.authenticate(token);
    if (!profile) return null;
    return { playerId: profile.player_id, playerCode: profile.friend_code, defaultAuthorName: profile.display_name };
  }

  private loadHistoryMap(feedbackIds: readonly string[]): Map<string, FeedbackLedgerEntry[]> {
    const map = new Map<string, FeedbackLedgerEntry[]>();
    // Cloudflare Durable Object SQLite caps bound variables per query at 100 (`SQLITE_MAX_VARIABLE_NUMBER`).
    for (let i = 0; i < feedbackIds.length; i += 90) {
      const slice = feedbackIds.slice(i, i + 90);
      for (const row of sqlAll<ItemFeedbackHistoryRow>(
        this.sql, `SELECT * FROM item_feedback_history WHERE feedback_id IN (${slice.map(() => '?').join(', ')}) ORDER BY round_num ASC`, ...slice,
      )) {
        const list = map.get(row.feedback_id) ?? [];
        list.push(rowToHistoryEntry(row));
        map.set(row.feedback_id, list);
      }
    }
    return map;
  }

  private archiveAddressedRow(row: ItemFeedbackRow, agentReply: string, resolvedInVersion: string, resolvedAt: number, updateLatest: boolean): void {
    const latest = sqlOne<{ id: string; round_num: number }>(
      this.sql, `SELECT id, round_num FROM item_feedback_history WHERE feedback_id = ? ORDER BY round_num DESC LIMIT 1`, row.id,
    );
    if (updateLatest && latest) {
      this.sql.exec(`UPDATE item_feedback_history SET agent_reply = ?, resolved_in_version = ?, resolved_at = ? WHERE id = ?`, agentReply, resolvedInVersion, resolvedAt, latest.id);
      return;
    }
    this.sql.exec(
      `INSERT INTO item_feedback_history (
        id, feedback_id, player_id, target_type, target_id, round_num, verdict, tags_json, note,
        copy_snapshot, app_version, balance_era, submitted_at, agent_reply, resolved_in_version, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      generateId(), row.id, row.player_id, row.target_type, row.target_id, (latest?.round_num ?? 0) + 1,
      row.verdict, row.tags_json, row.note, row.copy_snapshot, row.app_version, row.balance_era,
      row.updated_at, agentReply, resolvedInVersion, resolvedAt,
    );
  }

  async upsertFeedback(body: SubmitItemFeedbackRequest, token?: string | null): Promise<{ ok: true; entry: ItemFeedbackEntry; created: boolean } | ErrRes> {
    if (!body || !isValidFeedbackTargetType(body.targetType)) return fail(400, 'Could not recognize that item category.');
    const targetId = sanitizeFeedbackTargetId(body.targetId);
    if (!targetId) return fail(400, 'Please pick an item before sending feedback.');
    if (!isValidFeedbackVerdict(body.verdict)) return fail(400, 'Please choose a rating before sending feedback.');
    const identity = await this.resolveFeedbackIdentity(token);
    if (!identity) return fail(401, AUTH_FEEDBACK_ERR);

    const rawTargetName = sanitizeFeedbackText(body.targetName, 80);
    const parentId = sanitizeFeedbackTargetId(body.parentId);
    const authorName = sanitizeFeedbackAuthorName(body.authorName, identity.defaultAuthorName);
    const tagsJson = JSON.stringify(sanitizeFeedbackTags(body.tags));
    const note = sanitizeFeedbackText(body.note, FEEDBACK_MAX_NOTE_LENGTH);
    const copySnapshot = sanitizeFeedbackText(body.copySnapshot, FEEDBACK_MAX_SNAPSHOT_LENGTH);
    const appVersion = sanitizeFeedbackText(body.appVersion, 24);
    const balanceEra = sanitizeFeedbackText(body.balanceEra, 24);
    const fightContext = sanitizeFightContext(body.fightContext);
    const fightContextJson = fightContext ? JSON.stringify(fightContext) : null;
    const now = Date.now();

    // Strictly scoped to authenticated player's own player_id — never adopt or overwrite `code:<victim>` rows.
    const existing = sqlOne<ItemFeedbackRow>(
      this.sql, `SELECT * FROM item_feedback WHERE player_id = ? AND target_type = ? AND target_id = ? LIMIT 1`,
      identity.playerId, body.targetType, targetId,
    );

    if (existing) {
      if (existing.status === 'addressed' && !(this.loadHistoryMap([existing.id]).get(existing.id)?.length)) {
        this.archiveAddressedRow(existing, existing.agent_reply || '', existing.resolved_in_version || '', existing.updated_at, false);
      }
      const wasClosed = existing.status !== 'open';
      this.sql.exec(
        `UPDATE item_feedback SET target_name = ?, parent_id = ?, player_code = ?, author_name = ?,
           verdict = ?, tags_json = ?, note = ?, copy_snapshot = ?, app_version = ?, balance_era = ?,
           fight_context_json = COALESCE(?, fight_context_json), status = 'open',
           agent_reply = ?, resolved_in_version = ?, updated_at = ? WHERE id = ?`,
        rawTargetName || existing.target_name || targetId, parentId || existing.parent_id,
        identity.playerCode, authorName, body.verdict, tagsJson, note, copySnapshot || existing.copy_snapshot,
        appVersion || existing.app_version, balanceEra || existing.balance_era, fightContextJson,
        wasClosed ? null : existing.agent_reply, wasClosed ? null : existing.resolved_in_version, now, existing.id,
      );
      const updated = sqlOne<ItemFeedbackRow>(this.sql, `SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, existing.id)!;
      return { ok: true, entry: rowToItemFeedback(updated, this.loadHistoryMap([updated.id]).get(updated.id)), created: false };
    }

    const id = generateId();
    this.sql.exec(
      `INSERT INTO item_feedback (
        id, target_type, target_id, target_name, parent_id, player_id, player_code, author_name,
        verdict, tags_json, note, copy_snapshot, app_version, balance_era, fight_context_json,
        status, agent_reply, resolved_in_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, NULL, ?, ?)`,
      id, body.targetType, targetId, rawTargetName || targetId, parentId, identity.playerId, identity.playerCode,
      authorName, body.verdict, tagsJson, note, copySnapshot, appVersion, balanceEra, fightContextJson, now, now,
    );
    return { ok: true, entry: rowToItemFeedback(sqlOne<ItemFeedbackRow>(this.sql, `SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, id)!), created: true };
  }

  async listMyFeedback(token?: string | null): Promise<{ ok: true; data: ListMyFeedbackResponse } | ErrRes> {
    const identity = await this.resolveFeedbackIdentity(token);
    if (!identity) return fail(401, AUTH_FEEDBACK_ERR);
    const rows = sqlAll<ItemFeedbackRow>(
      this.sql, `SELECT * FROM item_feedback WHERE player_id = ? ORDER BY updated_at DESC LIMIT 1000`, identity.playerId,
    );
    const historyMap = this.loadHistoryMap(rows.map(r => r.id));
    return { ok: true, data: { entries: rows.map(r => rowToItemFeedback(r, historyMap.get(r.id))), playerId: identity.playerId } };
  }

  async deleteMyFeedback(rawTargetType: string, rawTargetId: string, token?: string | null): Promise<{ ok: true; removed: boolean } | ErrRes> {
    if (!isValidFeedbackTargetType(rawTargetType)) return fail(400, 'Could not recognize that item category.');
    const targetId = sanitizeFeedbackTargetId(rawTargetId);
    if (!targetId) return fail(400, 'Could not find that feedback entry.');
    const identity = await this.resolveFeedbackIdentity(token);
    if (!identity) return fail(401, AUTH_FEEDBACK_ERR);
    const existing = sqlAll<{ id: string }>(
      this.sql, `SELECT id FROM item_feedback WHERE player_id = ? AND target_type = ? AND target_id = ?`,
      identity.playerId, rawTargetType, targetId,
    );
    for (const row of existing) {
      this.sql.exec(`DELETE FROM item_feedback_history WHERE feedback_id = ?`, row.id);
      this.sql.exec(`DELETE FROM item_feedback WHERE id = ?`, row.id);
    }
    return { ok: true, removed: existing.length > 0 };
  }

  async listFeedback(
    params: {
      status?: string | null; verdict?: string | null; targetType?: string | null; targetId?: string | null;
      author?: string | null; era?: string | null; since?: number; limit?: number;
    },
    adminKey?: string | null,
  ): Promise<{ ok: true; data: ListItemFeedbackResponse } | ErrRes> {
    const authErr = this.verifyAdminKey(adminKey);
    if (authErr) return authErr;

    const clauses: string[] = [];
    const args: SqlStorageValue[] = [];
    const add = (clause: string, ...vals: SqlStorageValue[]) => { clauses.push(clause); args.push(...vals); };
    if (params.status && params.status !== 'all' && isValidFeedbackStatus(params.status)) add('status = ?', params.status);
    if (params.verdict && params.verdict !== 'all' && isValidFeedbackVerdict(params.verdict)) add('verdict = ?', params.verdict);
    if (params.targetType && params.targetType !== 'all' && isValidFeedbackTargetType(params.targetType)) add('target_type = ?', params.targetType);
    const cleanTargetId = sanitizeFeedbackTargetId(params.targetId);
    if (cleanTargetId) add('target_id = ?', cleanTargetId);
    const era = trimStr(params.era, 24);
    if (era) add('balance_era = ?', era);
    if (typeof params.since === 'number' && Number.isFinite(params.since) && params.since > 0) add('updated_at >= ?', Math.round(params.since));
    const author = typeof params.author === 'string' ? params.author.trim().toLowerCase() : '';
    if (author) add('(LOWER(author_name) LIKE ? OR LOWER(player_code) = ?)', `%${author}%`, author);

    const limit = clampInt(typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 500, 1, 1000);
    const rows = sqlAll<ItemFeedbackRow>(
      this.sql, `SELECT * FROM item_feedback ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY updated_at DESC LIMIT ?`, ...args, limit,
    );
    const historyMap = this.loadHistoryMap(rows.map(r => r.id));
    const entries = rows.map(r => rowToItemFeedback(r, historyMap.get(r.id)));

    const aggMap = new Map<string, Omit<ItemFeedbackAggregate, 'topTags'> & { tagCounts: Map<FeedbackTagId, number> }>();
    for (const e of entries) {
      const key = `${e.targetType}:${e.targetId}`;
      let agg = aggMap.get(key);
      if (!agg) {
        agg = { targetType: e.targetType, targetId: e.targetId, targetName: e.targetName, total: 0, love: 0, ok: 0, needsWork: 0, deleteVotes: 0, openCount: 0, tagCounts: new Map() };
        aggMap.set(key, agg);
      }
      agg.total += 1;
      if (e.verdict === 'love') agg.love += 1;
      else if (e.verdict === 'ok') agg.ok += 1;
      else if (e.verdict === 'needs_work') agg.needsWork += 1;
      else if (e.verdict === 'delete') agg.deleteVotes += 1;
      if (e.status === 'open') agg.openCount += 1;
      for (const t of e.tags) agg.tagCounts.set(t, (agg.tagCounts.get(t) ?? 0) + 1);
    }
    const aggregates: ItemFeedbackAggregate[] = Array.from(aggMap.values())
      .map(({ tagCounts, ...rest }) => ({ ...rest, topTags: Array.from(tagCounts.entries()).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([t]) => t) }))
      .sort((a, b) => b.deleteVotes * 5 + b.needsWork * 3 + b.total - (a.deleteVotes * 5 + a.needsWork * 3 + a.total));
    return { ok: true, data: { entries, aggregates, totalCount: entries.length } };
  }

  async resolveFeedback(id: string, body: ResolveItemFeedbackRequest, adminKey?: string | null): Promise<{ ok: true; entry: ItemFeedbackEntry } | ErrRes> {
    const authErr = this.verifyAdminKey(adminKey);
    if (authErr) return authErr;
    const cleanId = sanitizeFeedbackText(id, 80);
    if (!cleanId) return fail(400, 'Could not find that feedback entry.');
    const existing = sqlOne<ItemFeedbackRow>(this.sql, `SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, cleanId);
    if (!existing) return fail(404, 'Feedback entry not found.');

    const nextStatus: FeedbackStatus = body.status && isValidFeedbackStatus(body.status) ? body.status : 'addressed';
    const agentReply = body.agentReply !== undefined ? sanitizeFeedbackText(body.agentReply, FEEDBACK_MAX_REPLY_LENGTH) || null : existing.agent_reply;
    const resolvedInVersion = body.resolvedInVersion !== undefined ? sanitizeFeedbackText(body.resolvedInVersion, 24) || null : existing.resolved_in_version;
    const now = Date.now();
    this.sql.exec(`UPDATE item_feedback SET status = ?, agent_reply = ?, resolved_in_version = ?, updated_at = ? WHERE id = ?`, nextStatus, agentReply, resolvedInVersion, now, cleanId);
    if (nextStatus === 'addressed') this.archiveAddressedRow(existing, agentReply ?? '', resolvedInVersion ?? '', now, existing.status === 'addressed');
    const updated = sqlOne<ItemFeedbackRow>(this.sql, `SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, cleanId)!;
    return { ok: true, entry: rowToItemFeedback(updated, this.loadHistoryMap([updated.id]).get(updated.id)) };
  }
}
