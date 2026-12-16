import { DurableObject } from 'cloudflare:workers';
import {
  SOCIAL_FRIEND_CODE_LENGTH, SOCIAL_MAX_APPEARANCE_BYTES, SOCIAL_MAX_LEADERBOARD_LIMIT,
  SOCIAL_MAX_RECORDING_BYTES, SOCIAL_REPLAY_ID_LENGTH, generateSocialCode, isValidScope,
  isValidSocialAudience, isValidSocialMetric, normalizeFriendCode, normalizeReplayId,
  sanitizeDisplayName, sanitizeFrozenAppearance, sanitizeFrozenWardrobe, sanitizePaceTrace,
  type FrozenAppearanceSnapshot, type FrozenWardrobeSnapshot, type LeaderboardResponse,
  type PaceTracePoint, type PairFriendResponse, type PatchProfileRequest, type SocialAudience,
  type SocialBuildSnapshot, type SocialFriendEntry, type SocialLeaderboardEntry, type SocialMetric,
  type SocialProfile, type SocialProfileWithToken, type SocialReplayBundle, type SocialReplayResponse,
  type SocialRivalSummary, type SocialRunMode, type SocialRunStats, type SubmitRunRequest,
  type SubmitRunResponse, type UpsertProfileRequest,
} from '../../../src/social/protocol';
import { safeDisplayNameForViewer, validateUsername, type UsernameInvalidReason } from '../../../src/social/username';
import type { CoopRoom } from './coopRoom';
import {
  FEEDBACK_MAX_NOTE_LENGTH, FEEDBACK_MAX_REPLY_LENGTH, FEEDBACK_MAX_SNAPSHOT_LENGTH,
  isValidFeedbackStatus, isValidFeedbackTargetType, isValidFeedbackVerdict,
  sanitizeFeedbackAuthorName, sanitizeFeedbackPlayerCode, sanitizeFeedbackTags,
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
  /** Cloudflare Container or Mac Tunnel base URL for 60 FPS clip rendering. */
  CLIP_RENDERER_URL?: string;
}

type SqlRow = Record<string, SqlStorageValue>;
type ProfileCore = { player_id: string; display_name: string; has_custom_name: number; fighter: string; wardrobe_json: string | null; friend_code: string };
type ProfileRow = SqlRow & ProfileCore & { token_hash: string; created_at: number; updated_at: number };
type FriendJoinRow = SqlRow & ProfileCore & { paired_at: number };
type RunJoinRow = SqlRow & {
  replay_id: string; scope: string; mode: string; player_id: string; display_name: string;
  has_custom_name: number; player_fighter: string; friend_code: string; seed: number;
  dpm: number; clear_ms: number; biggest_hit: number; total_damage: number; matches: number;
  mistakes: number; stars: number; victory: number; floors_cleared: number | null;
  act: number | null; ascension: number | null; build_json: string; pace_trace_json: string;
  appearance_json: string | null; app_version: string | null; balance_era: string | null;
  has_recording: number; created_at: number;
};
type RunReplayJoinRow = RunJoinRow & { replay_bundle_json: string | null };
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

type ErrRes = { ok: false; status: number; error: string };
type NameErrRes = ErrRes & { reason?: UsernameInvalidReason };
const fail = (status: number, error: string): ErrRes => ({ ok: false, status, error });

const RENAME_RATE_LIMIT_MAX = 12;
const RENAME_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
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
  const skillNodes = Array.isArray(raw?.skillNodes)
    ? raw.skillNodes.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 48).map(s => s.trim().slice(0, 48))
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
    fighter: trimStr(raw?.fighter, 32) ?? 'Orange Tabby', weapons, skillNodes,
    ...(Object.keys(upgrades).length > 0 ? { upgrades } : {}),
    ...optS('levelId', 20), ...optS('levelName', 48), ...optS('foeName', 48), ...optS('foeIcon', 64),
    ...optN('stars', 0, 25), ...optN('ascension', 0, 20), ...optS('mutatorId', 40), ...optS('mutatorName', 48),
    ...optS('dailyDate', 16), ...optN('floorsCleared', 0, 200), ...optN('act', 1, 20),
  };
}

function sanitizeStats(raw: SocialRunStats | undefined): SocialRunStats {
  return {
    dpm: clampInt(raw?.dpm, 0, 500_000_000), clearMs: clampInt(raw?.clearMs, 0, 3_600_000),
    biggestHit: clampInt(raw?.biggestHit, 0, 500_000_000), totalDamage: clampInt(raw?.totalDamage, 0, 5_000_000_000),
    matches: clampInt(raw?.matches, 0, 5_000), mistakes: clampInt(raw?.mistakes, 0, 5_000),
    stars: clampInt(raw?.stars, 0, 25), victory: Boolean(raw?.victory),
    ...(typeof raw?.floorsCleared === 'number' ? { floorsCleared: clampInt(raw.floorsCleared, 0, 200) } : {}),
    ...(typeof raw?.act === 'number' ? { act: clampInt(raw.act, 1, 20) } : {}),
    ...(typeof raw?.ascension === 'number' ? { ascension: clampInt(raw.ascension, 0, 20) } : {}),
  };
}

function profileBase(row: ProfileCore) {
  const wardrobe = parseStoredWardrobe(row.wardrobe_json);
  return {
    playerId: row.player_id, displayName: safeDisplayNameForViewer(row.display_name),
    hasCustomName: row.has_custom_name === 1, fighter: row.fighter,
    ...(wardrobe ? { wardrobe } : {}), friendCode: row.friend_code,
  };
}

const rowToProfile = (row: ProfileRow): SocialProfile => ({ ...profileBase(row), createdAt: row.created_at, updatedAt: row.updated_at });
const toFriendEntry = (row: ProfileCore, pairedAt: number): SocialFriendEntry => ({ ...profileBase(row), pairedAt });

function rowToRunBase(row: RunJoinRow) {
  const build = safeJsonParse<SocialBuildSnapshot>(row.build_json, { fighter: row.player_fighter || 'Orange Tabby', weapons: [], skillNodes: [] });
  const fighter = build.fighter || row.player_fighter || 'Orange Tabby';
  return {
    replayId: row.replay_id, scope: row.scope, mode: (row.mode === 'summit' ? 'summit' : 'adventure') as SocialRunMode,
    playerId: row.player_id, displayName: safeDisplayNameForViewer(row.display_name), hasCustomName: row.has_custom_name === 1,
    fighter, appearance: parseStoredAppearance(row.appearance_json, fighter), friendCode: row.friend_code, seed: row.seed,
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
): SocialLeaderboardEntry => ({
  rank, ...rowToRunBase(row), isSelf: viewerId !== null && row.player_id === viewerId, isFriend: viewerId !== null && friendSet.has(row.player_id),
});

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

export class SocialHub extends DurableObject<SocialEnv> {
  private renameHistory = new Map<string, number[]>();
  private get sql(): SqlStorage { return this.ctx.storage.sql; }

  constructor(ctx: DurableObjectState, env: SocialEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.initSchema(); });
  }

  private checkRenameRateLimit(playerId: string, now: number): boolean {
    const prev = (this.renameHistory.get(playerId) ?? []).filter(t => t > now - RENAME_RATE_LIMIT_WINDOW_MS);
    if (prev.length >= RENAME_RATE_LIMIT_MAX) { this.renameHistory.set(playerId, prev); return false; }
    prev.push(now);
    this.renameHistory.set(playerId, prev);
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
    ensureColumns(this.sql, 'runs', [['appearance_json', 'TEXT'], ['client_run_id', 'TEXT'], ['app_version', 'TEXT'], ['balance_era', 'TEXT']]);
    this.sql.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_token_hash ON profiles(token_hash);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_player_client ON runs(player_id, client_run_id) WHERE client_run_id IS NOT NULL;
    `);
  }

  private async authenticate(token: string | null | undefined): Promise<ProfileRow | null> {
    if (!token || typeof token !== 'string' || token.trim().length < 8) return null;
    return sqlOne<ProfileRow>(this.sql, `SELECT * FROM profiles WHERE token_hash = ? LIMIT 1`, await sha256Hex(token.trim()));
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

  private getRunByReplayId(replayId: string): RunReplayJoinRow | null {
    return sqlOne<RunReplayJoinRow>(
      this.sql,
      `SELECT r.*, p.display_name, p.has_custom_name, p.fighter AS player_fighter, p.friend_code
       FROM runs r INNER JOIN profiles p ON p.player_id = r.player_id WHERE r.replay_id = ? LIMIT 1`,
      replayId,
    );
  }

  private queryRankedRows(scope: string, metric: SocialMetric, playerIdsFilter: readonly string[] | null): RunJoinRow[] {
    const orderClause =
      metric === 'fastest' ? 'r.clear_ms ASC, r.dpm DESC, r.created_at ASC'
      : metric === 'biggest_hit' ? 'r.biggest_hit DESC, r.dpm DESC, r.created_at ASC'
      : 'r.dpm DESC, r.clear_ms ASC, r.created_at ASC';
    const where: string[] = ['r.scope = ?'];
    const params: SqlStorageValue[] = [scope];
    if (metric === 'fastest') where.push('r.victory = 1 AND r.clear_ms > 0');
    if (playerIdsFilter !== null) {
      if (playerIdsFilter.length === 0) return [];
      where.push(`r.player_id IN (${playerIdsFilter.map(() => '?').join(', ')})`);
      params.push(...playerIdsFilter);
    }
    return sqlAll<RunJoinRow>(
      this.sql,
      `WITH best_per_player AS (
        SELECT r.replay_id, r.scope, r.mode, r.player_id, p.display_name, p.has_custom_name,
               p.fighter AS player_fighter, p.friend_code, r.seed, r.dpm, r.clear_ms, r.biggest_hit,
               r.total_damage, r.matches, r.mistakes, r.stars, r.victory, r.floors_cleared, r.act,
               r.ascension, r.build_json, r.pace_trace_json, r.appearance_json, r.app_version,
               r.balance_era, r.has_recording, r.created_at,
               ROW_NUMBER() OVER (PARTITION BY r.player_id ORDER BY ${orderClause}) AS rn
        FROM runs r INNER JOIN profiles p ON p.player_id = r.player_id WHERE ${where.join(' AND ')}
      ) SELECT * FROM best_per_player WHERE rn = 1 ORDER BY ${orderClause.replace(/r\./g, '')}`,
      ...params,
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
    return { ok: true, friends: rows.map(r => toFriendEntry(r, r.paired_at)) };
  }

  async pairFriend(rawFriendCode: string, bearerToken?: string | null): Promise<{ ok: true; data: PairFriendResponse } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    const code = normalizeFriendCode(rawFriendCode);
    if (!code) return fail(400, 'Please enter a valid 6-character Friend Code.');
    const target = sqlOne<ProfileRow>(this.sql, `SELECT * FROM profiles WHERE friend_code = ? LIMIT 1`, code);
    if (!target) return fail(404, 'No player found with that friend code.');
    if (target.player_id === authed.player_id) return fail(400, 'You cannot add your own friend code.');
    const [a, b] = canonicalPair(authed.player_id, target.player_id);
    const existing = sqlOne<{ paired_at: number }>(this.sql, `SELECT paired_at FROM friendships WHERE player_a = ? AND player_b = ? LIMIT 1`, a, b);
    const now = existing?.paired_at ?? Date.now();
    if (!existing) this.sql.exec(`INSERT INTO friendships (player_a, player_b, paired_at) VALUES (?, ?, ?)`, a, b, now);
    return { ok: true, data: { alreadyFriends: Boolean(existing), friend: toFriendEntry(target, now) } };
  }

  async removeFriend(friendPlayerId: string, bearerToken?: string | null): Promise<{ ok: true; removed: boolean } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    if (!friendPlayerId || typeof friendPlayerId !== 'string') return fail(400, 'Could not find that friend — please try again.');
    const [a, b] = canonicalPair(authed.player_id, friendPlayerId.trim());
    const existed = Boolean(sqlOne(this.sql, `SELECT player_a FROM friendships WHERE player_a = ? AND player_b = ?`, a, b));
    this.sql.exec(`DELETE FROM friendships WHERE player_a = ? AND player_b = ?`, a, b);
    return { ok: true, removed: existed };
  }

  async submitRun(req: SubmitRunRequest, bearerToken?: string | null): Promise<{ ok: true; data: SubmitRunResponse; deduped?: boolean } | ErrRes> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return fail(401, 'Your session expired — please reconnect and try again.');
    if (!isValidScope(req.scope)) return fail(400, 'Could not save score to that leaderboard.');

    const scope = req.scope.trim();
    const stats = sanitizeStats(req.stats);
    const build = sanitizeBuild(req.build);
    const clientRunId = trimStr(req.clientRunId, 80) ?? null;
    const existing = clientRunId
      ? sqlOne<{ replay_id: string }>(this.sql, `SELECT replay_id FROM runs WHERE player_id = ? AND client_run_id = ? LIMIT 1`, authed.player_id, clientRunId)
      : null;
    const deduped = Boolean(existing);
    const replayId = existing?.replay_id ?? this.allocateUniqueCode(SOCIAL_REPLAY_ID_LENGTH, 'runs', 'replay_id', 'replay id');

    if (!deduped) {
      const replayBundleJson = serializeReplayBundle(req.replayBundle);
      this.sql.exec(
        `INSERT INTO runs (
          replay_id, scope, mode, player_id, seed, dpm, clear_ms, biggest_hit, total_damage, matches, mistakes,
          stars, victory, floors_cleared, act, ascension, build_json, pace_trace_json, appearance_json,
          client_run_id, app_version, balance_era, replay_bundle_json, has_recording, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        replayId, scope, req.mode === 'summit' ? 'summit' : 'adventure', authed.player_id, clampInt(req.seed, 1, 0x7fffffff),
        stats.dpm, stats.clearMs, stats.biggestHit, stats.totalDamage, stats.matches, stats.mistakes, stats.stars,
        stats.victory ? 1 : 0, stats.floorsCleared ?? null, stats.act ?? null, stats.ascension ?? null,
        JSON.stringify(build), JSON.stringify(sanitizePaceTrace(req.paceTrace)), serializeAppearance(req.appearance, build.fighter),
        clientRunId, trimStr(req.appVersion, 24) ?? null, trimStr(req.balanceEra, 24) ?? null,
        replayBundleJson, replayBundleJson ? 1 : 0, Date.now(),
      );
    }

    const friendSet = this.getFriendIdSet(authed.player_id);
    const friendFilter = [authed.player_id, ...friendSet];
    const rankOf = (rows: readonly RunJoinRow[]) => { const i = rows.findIndex(r => r.player_id === authed.player_id); return i >= 0 ? i + 1 : null; };
    const friendsDpm = this.queryRankedRows(scope, 'dpm', friendFilter);
    const ranks = {
      global: { dpm: rankOf(this.queryRankedRows(scope, 'dpm', null)), fastest: rankOf(this.queryRankedRows(scope, 'fastest', null)), biggest_hit: rankOf(this.queryRankedRows(scope, 'biggest_hit', null)) },
      friends: { dpm: rankOf(friendsDpm), fastest: rankOf(this.queryRankedRows(scope, 'fastest', friendFilter)), biggest_hit: rankOf(this.queryRankedRows(scope, 'biggest_hit', friendFilter)) },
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
    if (!rival && friendSet.size > 0) {
      const selfIdx = friendsDpm.findIndex(r => r.player_id === authed.player_id);
      if (selfIdx > 0) rival = makeRival(friendsDpm[selfIdx - 1], selfIdx, 'ahead');
      else if (selfIdx === 0 && friendsDpm.length > 1) rival = makeRival(friendsDpm[1], 2, 'behind');
    }
    return { ok: true, deduped, data: { replayId, scope, ranks, friendCount: friendSet.size, rival } };
  }

  async getLeaderboard(
    params: { scope: string; metric?: string | null; view?: string | null; limit?: number }, bearerToken?: string | null,
  ): Promise<{ ok: true; data: LeaderboardResponse } | ErrRes> {
    if (!isValidScope(params.scope)) return fail(400, 'Could not load that leaderboard — try refreshing.');
    const scope = params.scope.trim();
    const metric: SocialMetric = isValidSocialMetric(params.metric) ? params.metric : 'dpm';
    const view: SocialAudience = isValidSocialAudience(params.view) ? params.view : 'global';
    const limit = clampInt(typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 25, 1, SOCIAL_MAX_LEADERBOARD_LIMIT);
    const viewerId = (await this.authenticate(bearerToken))?.player_id ?? null;
    const friendSet = viewerId ? this.getFriendIdSet(viewerId) : new Set<string>();
    if (view === 'friends' && !viewerId) {
      return { ok: true, data: { scope, metric, view, entries: [], selfEntry: null, totalCount: 0, friendCount: 0 } };
    }
    const allRows = this.queryRankedRows(scope, metric, view === 'friends' ? [viewerId!, ...friendSet] : null);
    const selfIdx = viewerId ? allRows.findIndex(r => r.player_id === viewerId) : -1;
    return {
      ok: true,
      data: {
        scope, metric, view,
        entries: allRows.slice(0, limit).map((row, i) => rowToLeaderboardEntry(row, i + 1, viewerId, friendSet)),
        selfEntry: selfIdx >= 0 ? rowToLeaderboardEntry(allRows[selfIdx], selfIdx + 1, viewerId, friendSet) : null,
        totalCount: allRows.length, friendCount: friendSet.size,
      },
    };
  }

  async getReplay(rawReplayId: string): Promise<{ ok: true; data: SocialReplayResponse } | ErrRes> {
    const replayId = normalizeReplayId(rawReplayId);
    if (!replayId) return fail(400, "That replay code doesn't look right — double-check it and try again.");
    const row = this.getRunByReplayId(replayId);
    if (!row) return fail(404, "We couldn't find that replay — it may have expired.");
    return { ok: true, data: { ...rowToRunBase(row), replayBundle: safeJsonParse<SocialReplayBundle | null>(row.replay_bundle_json ?? null, null) } };
  }

  private async resolveFeedbackIdentity(token: string | null | undefined, rawPlayerCode: string | null | undefined) {
    const profile = await this.authenticate(token);
    const cleanedCode = sanitizeFeedbackPlayerCode(rawPlayerCode);
    if (profile) return { playerId: profile.player_id, playerCode: cleanedCode || profile.friend_code, defaultAuthorName: profile.display_name };
    return cleanedCode.length >= 4 ? { playerId: `code:${cleanedCode}`, playerCode: cleanedCode, defaultAuthorName: cleanedCode } : null;
  }

  private feedbackOwnerIds(playerId: string, rawPlayerCode?: string | null): string[] {
    const cleaned = sanitizeFeedbackPlayerCode(rawPlayerCode);
    return cleaned.length >= 4 && !playerId.startsWith('code:') ? [playerId, `code:${cleaned}`] : [playerId];
  }

  private loadHistoryMap(feedbackIds: readonly string[]): Map<string, FeedbackLedgerEntry[]> {
    const map = new Map<string, FeedbackLedgerEntry[]>();
    for (let i = 0; i < feedbackIds.length; i += 200) {
      const slice = feedbackIds.slice(i, i + 200);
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
    const identity = await this.resolveFeedbackIdentity(token, body.playerCode);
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

    const ownerIds = this.feedbackOwnerIds(identity.playerId, body.playerCode);
    const findRow = (pid: string) => sqlOne<ItemFeedbackRow>(
      this.sql, `SELECT * FROM item_feedback WHERE player_id = ? AND target_type = ? AND target_id = ? LIMIT 1`, pid, body.targetType, targetId,
    );
    let existing = findRow(ownerIds[0]);
    let migratingFromCode = false;
    if (!existing && ownerIds.length > 1) {
      existing = findRow(ownerIds[1]);
      migratingFromCode = Boolean(existing);
    }

    if (existing) {
      if (existing.status === 'addressed' && !(this.loadHistoryMap([existing.id]).get(existing.id)?.length)) {
        this.archiveAddressedRow(existing, existing.agent_reply || '', existing.resolved_in_version || '', existing.updated_at, false);
      }
      const wasClosed = existing.status !== 'open';
      this.sql.exec(
        `UPDATE item_feedback SET player_id = ?, target_name = ?, parent_id = ?, player_code = ?, author_name = ?,
           verdict = ?, tags_json = ?, note = ?, copy_snapshot = ?, app_version = ?, balance_era = ?,
           fight_context_json = COALESCE(?, fight_context_json), status = 'open',
           agent_reply = ?, resolved_in_version = ?, updated_at = ? WHERE id = ?`,
        identity.playerId, rawTargetName || existing.target_name || targetId, parentId || existing.parent_id,
        identity.playerCode, authorName, body.verdict, tagsJson, note, copySnapshot || existing.copy_snapshot,
        appVersion || existing.app_version, balanceEra || existing.balance_era, fightContextJson,
        wasClosed ? null : existing.agent_reply, wasClosed ? null : existing.resolved_in_version, now, existing.id,
      );
      if (migratingFromCode) this.sql.exec(`UPDATE item_feedback_history SET player_id = ? WHERE feedback_id = ?`, identity.playerId, existing.id);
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

  async listMyFeedback(token?: string | null, rawPlayerCode?: string | null): Promise<{ ok: true; data: ListMyFeedbackResponse } | ErrRes> {
    const identity = await this.resolveFeedbackIdentity(token, rawPlayerCode);
    if (!identity) return fail(401, AUTH_FEEDBACK_ERR);
    const ids = this.feedbackOwnerIds(identity.playerId, rawPlayerCode);
    const rows = sqlAll<ItemFeedbackRow>(
      this.sql, `SELECT * FROM item_feedback WHERE player_id IN (${ids.map(() => '?').join(', ')}) ORDER BY updated_at DESC LIMIT 1000`, ...ids,
    );
    const historyMap = this.loadHistoryMap(rows.map(r => r.id));
    return { ok: true, data: { entries: rows.map(r => rowToItemFeedback(r, historyMap.get(r.id))), playerId: identity.playerId } };
  }

  async deleteMyFeedback(rawTargetType: string, rawTargetId: string, token?: string | null, rawPlayerCode?: string | null): Promise<{ ok: true; removed: boolean } | ErrRes> {
    if (!isValidFeedbackTargetType(rawTargetType)) return fail(400, 'Could not recognize that item category.');
    const targetId = sanitizeFeedbackTargetId(rawTargetId);
    if (!targetId) return fail(400, 'Could not find that feedback entry.');
    const identity = await this.resolveFeedbackIdentity(token, rawPlayerCode);
    if (!identity) return fail(401, AUTH_FEEDBACK_ERR);
    const ids = this.feedbackOwnerIds(identity.playerId, rawPlayerCode);
    const existing = sqlAll<{ id: string }>(
      this.sql, `SELECT id FROM item_feedback WHERE player_id IN (${ids.map(() => '?').join(', ')}) AND target_type = ? AND target_id = ?`,
      ...ids, rawTargetType, targetId,
    );
    for (const row of existing) {
      this.sql.exec(`DELETE FROM item_feedback_history WHERE feedback_id = ?`, row.id);
      this.sql.exec(`DELETE FROM item_feedback WHERE id = ?`, row.id);
    }
    return { ok: true, removed: existing.length > 0 };
  }

  async listFeedback(params: {
    status?: string | null; verdict?: string | null; targetType?: string | null; targetId?: string | null;
    author?: string | null; era?: string | null; since?: number; limit?: number;
  }): Promise<{ ok: true; data: ListItemFeedbackResponse }> {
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
    const expectedKey = (this.env.FEEDBACK_ADMIN_KEY || '').trim();
    if (!expectedKey) return fail(503, 'Feedback admin controls are currently unavailable.');
    const provided = (adminKey || '').trim();
    if (!provided || !constantTimeEqual(provided, expectedKey)) return fail(401, 'Admin sign-in failed — check your key and try again.');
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
