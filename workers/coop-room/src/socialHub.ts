import { DurableObject } from 'cloudflare:workers';
import {
  SOCIAL_FRIEND_CODE_LENGTH,
  SOCIAL_MAX_APPEARANCE_BYTES,
  SOCIAL_MAX_LEADERBOARD_LIMIT,
  SOCIAL_MAX_RECORDING_BYTES,
  SOCIAL_REPLAY_ID_LENGTH,
  generateSocialCode,
  isValidScope,
  isValidSocialAudience,
  isValidSocialMetric,
  normalizeFriendCode,
  normalizeReplayId,
  sanitizeDisplayName,
  sanitizeFrozenAppearance,
  sanitizeFrozenWardrobe,
  sanitizePaceTrace,
  type FrozenAppearanceSnapshot,
  type FrozenWardrobeSnapshot,
  type LeaderboardResponse,
  type PaceTracePoint,
  type PairFriendResponse,
  type PatchProfileRequest,
  type SocialAudience,
  type SocialBuildSnapshot,
  type SocialFriendEntry,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SocialProfile,
  type SocialProfileWithToken,
  type SocialReplayBundle,
  type SocialReplayResponse,
  type SocialRivalSummary,
  type SocialRunMode,
  type SocialRunStats,
  type SubmitRunRequest,
  type SubmitRunResponse,
  type UpsertProfileRequest,
} from '../../../src/social/protocol';
import {
  safeDisplayNameForViewer,
  validateUsername,
  type UsernameInvalidReason,
} from '../../../src/social/username';
import type { CoopRoom } from './coopRoom';
import {
  FEEDBACK_MAX_NOTE_LENGTH,
  FEEDBACK_MAX_REPLY_LENGTH,
  FEEDBACK_MAX_SNAPSHOT_LENGTH,
  isValidFeedbackStatus,
  isValidFeedbackTargetType,
  isValidFeedbackVerdict,
  sanitizeFeedbackAuthorName,
  sanitizeFeedbackPlayerCode,
  sanitizeFeedbackTags,
  sanitizeFeedbackTargetId,
  sanitizeFeedbackText,
  sanitizeFightContext,
  type FeedbackFightContext,
  type FeedbackLedgerEntry,
  type FeedbackStatus,
  type FeedbackTagId,
  type FeedbackTargetType,
  type FeedbackVerdict,
  type ItemFeedbackAggregate,
  type ItemFeedbackEntry,
  type ListItemFeedbackResponse,
  type ListMyFeedbackResponse,
  type ResolveItemFeedbackRequest,
  type SubmitItemFeedbackRequest,
} from '../../../src/feedback/protocol';

export interface SocialEnv {
  COOP_ROOM: DurableObjectNamespace<CoopRoom>;
  SOCIAL_HUB: DurableObjectNamespace<SocialHub>;
  APP_BASE_URL?: string;
  FEEDBACK_ADMIN_KEY?: string;
  /** Cloudflare Container or Mac Tunnel base URL for 60 FPS clip rendering. */
  CLIP_RENDERER_URL?: string;
}

interface ProfileRow {
  [key: string]: SqlStorageValue;
  player_id: string;
  token_hash: string;
  display_name: string;
  has_custom_name: number;
  fighter: string;
  wardrobe_json: string | null;
  friend_code: string;
  created_at: number;
  updated_at: number;
}

interface FriendJoinRow {
  [key: string]: SqlStorageValue;
  player_id: string;
  display_name: string;
  has_custom_name: number;
  fighter: string;
  wardrobe_json: string | null;
  friend_code: string;
  paired_at: number;
}

interface RunJoinRow {
  [key: string]: SqlStorageValue;
  replay_id: string;
  scope: string;
  mode: string;
  player_id: string;
  display_name: string;
  has_custom_name: number;
  player_fighter: string;
  friend_code: string;
  seed: number;
  dpm: number;
  clear_ms: number;
  biggest_hit: number;
  total_damage: number;
  matches: number;
  mistakes: number;
  stars: number;
  victory: number;
  floors_cleared: number | null;
  act: number | null;
  ascension: number | null;
  build_json: string;
  pace_trace_json: string;
  appearance_json: string | null;
  app_version: string | null;
  balance_era: string | null;
  has_recording: number;
  created_at: number;
}

interface RunReplayJoinRow extends RunJoinRow {
  replay_bundle_json: string | null;
}

interface ItemFeedbackRow {
  [key: string]: SqlStorageValue;
  id: string;
  target_type: string;
  target_id: string;
  target_name: string;
  parent_id: string | null;
  player_id: string;
  player_code: string;
  author_name: string;
  verdict: string;
  tags_json: string;
  note: string;
  copy_snapshot: string;
  app_version: string;
  balance_era: string;
  fight_context_json: string | null;
  status: string;
  agent_reply: string | null;
  resolved_in_version: string | null;
  created_at: number;
  updated_at: number;
}

interface ItemFeedbackHistoryRow {
  [key: string]: SqlStorageValue;
  id: string;
  feedback_id: string;
  player_id: string;
  target_type: string;
  target_id: string;
  round_num: number;
  verdict: string;
  tags_json: string;
  note: string;
  copy_snapshot: string;
  app_version: string;
  balance_era: string;
  submitted_at: number;
  agent_reply: string;
  resolved_in_version: string;
  resolved_at: number;
}

function rowToHistoryEntry(row: ItemFeedbackHistoryRow): FeedbackLedgerEntry {
  const verdict: FeedbackVerdict = isValidFeedbackVerdict(row.verdict) ? row.verdict : 'ok';
  return {
    id: row.id,
    round: row.round_num,
    verdict,
    tags: sanitizeFeedbackTags(safeParse<unknown>(row.tags_json, [])),
    note: row.note || '',
    copySnapshot: row.copy_snapshot || '',
    appVersion: row.app_version || '',
    balanceEra: row.balance_era || '',
    submittedAt: row.submitted_at,
    agentReply: row.agent_reply || '',
    resolvedInVersion: row.resolved_in_version || '',
    resolvedAt: row.resolved_at,
  };
}

function rowToItemFeedback(
  row: ItemFeedbackRow,
  history?: FeedbackLedgerEntry[],
): ItemFeedbackEntry {
  const targetType: FeedbackTargetType = isValidFeedbackTargetType(row.target_type)
    ? row.target_type
    : 'weapon';
  const verdict: FeedbackVerdict = isValidFeedbackVerdict(row.verdict) ? row.verdict : 'ok';
  const status: FeedbackStatus = isValidFeedbackStatus(row.status) ? row.status : 'open';
  const tags = sanitizeFeedbackTags(safeParse<unknown>(row.tags_json, []));
  const fightContext = sanitizeFightContext(safeParse<unknown>(row.fight_context_json, undefined));
  return {
    id: row.id,
    targetType,
    targetId: row.target_id,
    targetName: row.target_name || row.target_id,
    ...(row.parent_id ? { parentId: row.parent_id } : {}),
    playerId: row.player_id,
    playerCode: row.player_code,
    authorName: row.author_name || 'Player',
    verdict,
    tags,
    note: row.note || '',
    copySnapshot: row.copy_snapshot || '',
    appVersion: row.app_version || '',
    balanceEra: row.balance_era || '',
    ...(fightContext ? { fightContext } : {}),
    status,
    ...(row.agent_reply ? { agentReply: row.agent_reply } : {}),
    ...(row.resolved_in_version ? { resolvedInVersion: row.resolved_in_version } : {}),
    ...(history && history.length > 0 ? { history } : {}),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = Math.round(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function sanitizeBuild(raw: SocialBuildSnapshot | undefined): SocialBuildSnapshot {
  const weapons = Array.isArray(raw?.weapons)
    ? raw.weapons
        .filter(w => w && typeof w.id === 'string' && w.id.trim().length > 0)
        .slice(0, 12)
        .map(w => ({
          id: w.id.trim().slice(0, 48),
          level: clampInt(w.level, 1, 10),
          ...(typeof w.evolutionId === 'string' && w.evolutionId.trim()
            ? { evolutionId: w.evolutionId.trim().slice(0, 80) }
            : {}),
        }))
    : [];

  const skillNodes = Array.isArray(raw?.skillNodes)
    ? raw.skillNodes
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 48)
        .map(s => s.trim().slice(0, 48))
    : [];

  const upgrades: Record<string, number> = {};
  if (raw?.upgrades && typeof raw.upgrades === 'object') {
    for (const [k, v] of Object.entries(raw.upgrades)) {
      if (typeof k === 'string' && k.length <= 32) {
        const tier = clampInt(v, 0, 10);
        if (tier > 0) upgrades[k] = tier;
      }
    }
  }

  return {
    fighter: typeof raw?.fighter === 'string' && raw.fighter.trim() ? raw.fighter.trim().slice(0, 32) : 'Orange Tabby',
    weapons,
    skillNodes,
    ...(Object.keys(upgrades).length > 0 ? { upgrades } : {}),
    ...(typeof raw?.levelId === 'string' && raw.levelId.trim() ? { levelId: raw.levelId.trim().slice(0, 20) } : {}),
    ...(typeof raw?.levelName === 'string' && raw.levelName.trim() ? { levelName: raw.levelName.trim().slice(0, 48) } : {}),
    ...(typeof raw?.foeName === 'string' && raw.foeName.trim() ? { foeName: raw.foeName.trim().slice(0, 48) } : {}),
    ...(typeof raw?.foeIcon === 'string' && raw.foeIcon.trim() ? { foeIcon: raw.foeIcon.trim().slice(0, 64) } : {}),
    ...(typeof raw?.stars === 'number' ? { stars: clampInt(raw.stars, 0, 3) } : {}),
    ...(typeof raw?.ascension === 'number' ? { ascension: clampInt(raw.ascension, 0, 20) } : {}),
    ...(typeof raw?.mutatorId === 'string' && raw.mutatorId.trim() ? { mutatorId: raw.mutatorId.trim().slice(0, 40) } : {}),
    ...(typeof raw?.mutatorName === 'string' && raw.mutatorName.trim() ? { mutatorName: raw.mutatorName.trim().slice(0, 48) } : {}),
    ...(typeof raw?.dailyDate === 'string' && raw.dailyDate.trim() ? { dailyDate: raw.dailyDate.trim().slice(0, 16) } : {}),
    ...(typeof raw?.floorsCleared === 'number' ? { floorsCleared: clampInt(raw.floorsCleared, 0, 200) } : {}),
    ...(typeof raw?.act === 'number' ? { act: clampInt(raw.act, 1, 20) } : {}),
  };
}

function sanitizeStats(raw: SocialRunStats | undefined): SocialRunStats {
  return {
    dpm: clampInt(raw?.dpm, 0, 5_000_000),
    clearMs: clampInt(raw?.clearMs, 0, 3_600_000),
    biggestHit: clampInt(raw?.biggestHit, 0, 5_000_000),
    totalDamage: clampInt(raw?.totalDamage, 0, 50_000_000),
    matches: clampInt(raw?.matches, 0, 5_000),
    mistakes: clampInt(raw?.mistakes, 0, 5_000),
    stars: clampInt(raw?.stars, 0, 3),
    victory: Boolean(raw?.victory),
    ...(typeof raw?.floorsCleared === 'number' ? { floorsCleared: clampInt(raw.floorsCleared, 0, 200) } : {}),
    ...(typeof raw?.act === 'number' ? { act: clampInt(raw.act, 1, 20) } : {}),
    ...(typeof raw?.ascension === 'number' ? { ascension: clampInt(raw.ascension, 0, 20) } : {}),
  };
}

function parseStoredWardrobe(raw: string | null | undefined): FrozenWardrobeSnapshot | null {
  if (!raw) return null;
  const parsed = safeParse<unknown>(raw, null);
  if (!parsed || typeof parsed !== 'object') return null;
  return sanitizeFrozenWardrobe(parsed);
}

function parseStoredAppearance(
  raw: string | null | undefined,
  fallbackFighter: string,
): FrozenAppearanceSnapshot | null {
  if (!raw) return null;
  const parsed = safeParse<unknown>(raw, null);
  return sanitizeFrozenAppearance(parsed, fallbackFighter);
}

function rowToProfile(row: ProfileRow): SocialProfile {
  const wardrobe = parseStoredWardrobe(row.wardrobe_json);
  return {
    playerId: row.player_id,
    displayName: safeDisplayNameForViewer(row.display_name),
    hasCustomName: row.has_custom_name === 1,
    fighter: row.fighter,
    ...(wardrobe ? { wardrobe } : {}),
    friendCode: row.friend_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToLeaderboardEntry(
  row: RunJoinRow,
  rank: number,
  viewerId: string | null,
  friendSet: ReadonlySet<string>,
): SocialLeaderboardEntry {
  const build = safeParse<SocialBuildSnapshot>(row.build_json, {
    fighter: row.player_fighter || 'Orange Tabby',
    weapons: [],
    skillNodes: [],
  });
  const paceTrace = safeParse<PaceTracePoint[]>(row.pace_trace_json, []);
  const fighter = build.fighter || row.player_fighter || 'Orange Tabby';
  const appearance = parseStoredAppearance(row.appearance_json, fighter);
  return {
    rank,
    replayId: row.replay_id,
    scope: row.scope,
    mode: row.mode === 'summit' ? 'summit' : 'adventure',
    playerId: row.player_id,
    displayName: safeDisplayNameForViewer(row.display_name),
    hasCustomName: row.has_custom_name === 1,
    fighter,
    appearance,
    friendCode: row.friend_code,
    seed: row.seed,
    stats: {
      dpm: row.dpm,
      clearMs: row.clear_ms,
      biggestHit: row.biggest_hit,
      totalDamage: row.total_damage,
      matches: row.matches,
      mistakes: row.mistakes,
      stars: row.stars,
      victory: row.victory === 1,
      ...(row.floors_cleared !== null ? { floorsCleared: row.floors_cleared } : {}),
      ...(row.act !== null ? { act: row.act } : {}),
      ...(row.ascension !== null ? { ascension: row.ascension } : {}),
    },
    build,
    paceTrace,
    hasRecording: row.has_recording === 1,
    createdAt: row.created_at,
    ...(row.app_version ? { appVersion: row.app_version } : {}),
    ...(row.balance_era ? { balanceEra: row.balance_era } : {}),
    isSelf: viewerId !== null && row.player_id === viewerId,
    isFriend: viewerId !== null && friendSet.has(row.player_id),
  };
}

const RENAME_RATE_LIMIT_MAX = 12;
const RENAME_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

export class SocialHub extends DurableObject<SocialEnv> {
  private renameHistory = new Map<string, number[]>();

  constructor(ctx: DurableObjectState, env: SocialEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
    });
  }

  private ensureColumn(table: string, column: string, columnDef: string): void {
    const cols = this.ctx.storage.sql
      .exec<{ name: string }>(`PRAGMA table_info(${table})`)
      .toArray();
    if (!cols.some(c => c.name === column)) {
      this.ctx.storage.sql.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${columnDef}`);
    }
  }

  private checkRenameRateLimit(playerId: string, now: number): boolean {
    const cutoff = now - RENAME_RATE_LIMIT_WINDOW_MS;
    const prev = (this.renameHistory.get(playerId) ?? []).filter(t => t > cutoff);
    if (prev.length >= RENAME_RATE_LIMIT_MAX) {
      this.renameHistory.set(playerId, prev);
      return false;
    }
    prev.push(now);
    this.renameHistory.set(playerId, prev);
    return true;
  }

  private initSchema(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS profiles (
        player_id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        has_custom_name INTEGER NOT NULL DEFAULT 0,
        fighter TEXT NOT NULL,
        wardrobe_json TEXT,
        friend_code TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_profiles_friend_code ON profiles(friend_code);

      CREATE TABLE IF NOT EXISTS friendships (
        player_a TEXT NOT NULL,
        player_b TEXT NOT NULL,
        paired_at INTEGER NOT NULL,
        PRIMARY KEY (player_a, player_b)
      );
      CREATE INDEX IF NOT EXISTS idx_friendships_a ON friendships(player_a);
      CREATE INDEX IF NOT EXISTS idx_friendships_b ON friendships(player_b);

      CREATE TABLE IF NOT EXISTS runs (
        replay_id TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        mode TEXT NOT NULL,
        player_id TEXT NOT NULL,
        seed INTEGER NOT NULL,
        dpm INTEGER NOT NULL,
        clear_ms INTEGER NOT NULL,
        biggest_hit INTEGER NOT NULL,
        total_damage INTEGER NOT NULL,
        matches INTEGER NOT NULL,
        mistakes INTEGER NOT NULL,
        stars INTEGER NOT NULL,
        victory INTEGER NOT NULL,
        floors_cleared INTEGER,
        act INTEGER,
        ascension INTEGER,
        build_json TEXT NOT NULL,
        pace_trace_json TEXT NOT NULL,
        appearance_json TEXT,
        client_run_id TEXT,
        app_version TEXT,
        balance_era TEXT,
        replay_bundle_json TEXT,
        has_recording INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_runs_scope_dpm ON runs(scope, dpm DESC, clear_ms ASC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_fastest ON runs(scope, victory, clear_ms ASC, dpm DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_hit ON runs(scope, biggest_hit DESC, dpm DESC);
      CREATE INDEX IF NOT EXISTS idx_runs_scope_player ON runs(scope, player_id);

      CREATE TABLE IF NOT EXISTS item_feedback (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_name TEXT NOT NULL,
        parent_id TEXT,
        player_id TEXT NOT NULL,
        player_code TEXT NOT NULL,
        author_name TEXT NOT NULL,
        verdict TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        note TEXT NOT NULL,
        copy_snapshot TEXT NOT NULL,
        app_version TEXT NOT NULL,
        balance_era TEXT NOT NULL,
        fight_context_json TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        agent_reply TEXT,
        resolved_in_version TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(player_id, target_type, target_id)
      );
      CREATE INDEX IF NOT EXISTS idx_feedback_status_updated ON item_feedback(status, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_target ON item_feedback(target_type, target_id);
      CREATE INDEX IF NOT EXISTS idx_feedback_player ON item_feedback(player_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_feedback_verdict ON item_feedback(verdict, status);

      CREATE TABLE IF NOT EXISTS item_feedback_history (
        id TEXT PRIMARY KEY,
        feedback_id TEXT NOT NULL,
        player_id TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        round_num INTEGER NOT NULL,
        verdict TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        note TEXT NOT NULL,
        copy_snapshot TEXT NOT NULL,
        app_version TEXT NOT NULL,
        balance_era TEXT NOT NULL,
        submitted_at INTEGER NOT NULL,
        agent_reply TEXT NOT NULL,
        resolved_in_version TEXT NOT NULL,
        resolved_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_feedback_history_feedback ON item_feedback_history(feedback_id, round_num ASC);
      CREATE INDEX IF NOT EXISTS idx_feedback_history_target ON item_feedback_history(target_type, target_id, resolved_at DESC);
    `);

    // Idempotent column & index migrations for live DO SQLite instances predating these columns
    this.ensureColumn('profiles', 'has_custom_name', 'INTEGER NOT NULL DEFAULT 0');
    this.ensureColumn('profiles', 'wardrobe_json', 'TEXT');
    this.ensureColumn('runs', 'appearance_json', 'TEXT');
    this.ensureColumn('runs', 'client_run_id', 'TEXT');
    this.ensureColumn('runs', 'app_version', 'TEXT');
    this.ensureColumn('runs', 'balance_era', 'TEXT');

    this.ctx.storage.sql.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_token_hash ON profiles(token_hash);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_player_client ON runs(player_id, client_run_id) WHERE client_run_id IS NOT NULL;
    `);
  }

  private async authenticate(token: string | null | undefined): Promise<ProfileRow | null> {
    if (!token || typeof token !== 'string' || token.trim().length < 8) return null;
    const hash = await sha256Hex(token.trim());
    const rows = this.ctx.storage.sql
      .exec<ProfileRow>(`SELECT * FROM profiles WHERE token_hash = ? LIMIT 1`, hash)
      .toArray();
    return rows[0] ?? null;
  }

  private allocateUniqueFriendCode(): string {
    for (let attempt = 0; attempt < 24; attempt++) {
      const code = generateSocialCode(SOCIAL_FRIEND_CODE_LENGTH);
      const existing = this.ctx.storage.sql
        .exec<{ player_id: string }>(`SELECT player_id FROM profiles WHERE friend_code = ? LIMIT 1`, code)
        .toArray();
      if (existing.length === 0) return code;
    }
    throw new Error('Unable to allocate unique friend code');
  }

  private allocateUniqueReplayId(): string {
    for (let attempt = 0; attempt < 24; attempt++) {
      const id = generateSocialCode(SOCIAL_REPLAY_ID_LENGTH);
      const existing = this.ctx.storage.sql
        .exec<{ replay_id: string }>(`SELECT replay_id FROM runs WHERE replay_id = ? LIMIT 1`, id)
        .toArray();
      if (existing.length === 0) return id;
    }
    throw new Error('Unable to allocate unique replay id');
  }

  private getFriendIdSet(playerId: string): Set<string> {
    const rows = this.ctx.storage.sql
      .exec<{ friend_id: string }>(
        `SELECT CASE WHEN player_a = ? THEN player_b ELSE player_a END AS friend_id
         FROM friendships
         WHERE player_a = ? OR player_b = ?`,
        playerId,
        playerId,
        playerId,
      )
      .toArray();
    return new Set(rows.map(r => r.friend_id));
  }

  private queryRankedRows(
    scope: string,
    metric: SocialMetric,
    playerIdsFilter: readonly string[] | null,
  ): RunJoinRow[] {
    const orderClause =
      metric === 'fastest'
        ? 'r.clear_ms ASC, r.dpm DESC, r.created_at ASC'
        : metric === 'biggest_hit'
          ? 'r.biggest_hit DESC, r.dpm DESC, r.created_at ASC'
          : 'r.dpm DESC, r.clear_ms ASC, r.created_at ASC';

    const whereParts: string[] = ['r.scope = ?'];
    const params: SqlStorageValue[] = [scope];

    if (metric === 'fastest') {
      whereParts.push('r.victory = 1 AND r.clear_ms > 0');
    }

    if (playerIdsFilter !== null) {
      if (playerIdsFilter.length === 0) return [];
      const placeholders = playerIdsFilter.map(() => '?').join(', ');
      whereParts.push(`r.player_id IN (${placeholders})`);
      params.push(...playerIdsFilter);
    }

    const sql = `
      WITH best_per_player AS (
        SELECT
          r.replay_id,
          r.scope,
          r.mode,
          r.player_id,
          p.display_name,
          p.has_custom_name,
          p.fighter AS player_fighter,
          p.friend_code,
          r.seed,
          r.dpm,
          r.clear_ms,
          r.biggest_hit,
          r.total_damage,
          r.matches,
          r.mistakes,
          r.stars,
          r.victory,
          r.floors_cleared,
          r.act,
          r.ascension,
          r.build_json,
          r.pace_trace_json,
          r.appearance_json,
          r.app_version,
          r.balance_era,
          r.has_recording,
          r.created_at,
          ROW_NUMBER() OVER (PARTITION BY r.player_id ORDER BY ${orderClause}) AS rn
        FROM runs r
        INNER JOIN profiles p ON p.player_id = r.player_id
        WHERE ${whereParts.join(' AND ')}
      )
      SELECT * FROM best_per_player
      WHERE rn = 1
      ORDER BY ${orderClause.replace(/r\./g, '')}
    `;

    return this.ctx.storage.sql.exec<RunJoinRow>(sql, ...params).toArray();
  }

  // -------------------------------------------------------------------------
  // RPC Methods
  // -------------------------------------------------------------------------

  async getProfile(
    bearerToken?: string | null,
  ): Promise<{ ok: true; profile: SocialProfile } | { ok: false; status: number; error: string }> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };
    return { ok: true, profile: rowToProfile(authed) };
  }

  async upsertProfile(
    req: UpsertProfileRequest,
    bearerToken?: string | null,
  ): Promise<
    | { ok: true; profile: SocialProfileWithToken | SocialProfile; created: boolean }
    | { ok: false; status: number; error: string; reason?: UsernameInvalidReason }
  > {
    const fighter =
      typeof req.fighter === 'string' && req.fighter.trim()
        ? req.fighter.trim().slice(0, 32)
        : 'Orange Tabby';
    const now = Date.now();

    const hasTokenHeader = typeof bearerToken === 'string' && bearerToken.trim().length > 0;
    const authed = hasTokenHeader ? await this.authenticate(bearerToken) : null;
    if (hasTokenHeader && !authed) {
      return { ok: false, status: 401, error: 'Invalid or expired session token.' };
    }

    if (authed) {
      let nextName = authed.display_name;
      let nextHasCustom = authed.has_custom_name === 1;
      const requestedRaw = typeof req.displayName === 'string' ? req.displayName : '';
      const wantsCustom = req.hasCustomName === true || requestedRaw.trim() !== authed.display_name;

      if (wantsCustom) {
        const validation = validateUsername(requestedRaw);
        if (!validation.ok) {
          return { ok: false, status: 400, error: validation.message, reason: validation.reason };
        }
        if (
          validation.normalized !== authed.display_name &&
          !this.checkRenameRateLimit(authed.player_id, now)
        ) {
          return {
            ok: false,
            status: 429,
            error: 'Too many username changes. Please wait a few minutes.',
          };
        }
        nextName = validation.normalized;
        nextHasCustom = true;
      }

      const nextWardrobeJson =
        req.wardrobe !== undefined
          ? req.wardrobe
            ? JSON.stringify(sanitizeFrozenWardrobe(req.wardrobe))
            : null
          : authed.wardrobe_json;

      this.ctx.storage.sql.exec(
        `UPDATE profiles
         SET display_name = ?, has_custom_name = ?, fighter = ?, wardrobe_json = ?, updated_at = ?
         WHERE player_id = ?`,
        nextName,
        nextHasCustom ? 1 : 0,
        fighter,
        nextWardrobeJson,
        now,
        authed.player_id,
      );
      const wardrobe = parseStoredWardrobe(nextWardrobeJson);
      return {
        ok: true,
        created: false,
        profile: {
          playerId: authed.player_id,
          displayName: nextName,
          hasCustomName: nextHasCustom,
          fighter,
          ...(wardrobe ? { wardrobe } : {}),
          friendCode: authed.friend_code,
          createdAt: authed.created_at,
          updatedAt: now,
        },
      };
    }

    let initialName: string;
    let initialHasCustom = false;
    if (req.hasCustomName === true) {
      const validation = validateUsername(typeof req.displayName === 'string' ? req.displayName : '');
      if (!validation.ok) {
        return { ok: false, status: 400, error: validation.message, reason: validation.reason };
      }
      initialName = validation.normalized;
      initialHasCustom = true;
    } else {
      initialName = safeDisplayNameForViewer(sanitizeDisplayName(req.displayName));
    }

    const wardrobeObj = req.wardrobe ? sanitizeFrozenWardrobe(req.wardrobe) : null;
    const wardrobeJson = wardrobeObj ? JSON.stringify(wardrobeObj) : null;

    const playerId = generateId();
    const token = `${generateId()}_${generateId()}`;
    const tokenHash = await sha256Hex(token);
    const friendCode = this.allocateUniqueFriendCode();

    this.ctx.storage.sql.exec(
      `INSERT INTO profiles (
        player_id, token_hash, display_name, has_custom_name, fighter, wardrobe_json,
        friend_code, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      playerId,
      tokenHash,
      initialName,
      initialHasCustom ? 1 : 0,
      fighter,
      wardrobeJson,
      friendCode,
      now,
      now,
    );

    return {
      ok: true,
      created: true,
      profile: {
        playerId,
        displayName: initialName,
        hasCustomName: initialHasCustom,
        fighter,
        ...(wardrobeObj ? { wardrobe: wardrobeObj } : {}),
        friendCode,
        createdAt: now,
        updatedAt: now,
        token,
      },
    };
  }

  async patchProfile(
    req: PatchProfileRequest,
    bearerToken?: string | null,
  ): Promise<
    | { ok: true; profile: SocialProfile }
    | { ok: false; status: number; error: string; reason?: UsernameInvalidReason }
  > {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };

    const now = Date.now();
    let nextName = authed.display_name;
    let nextHasCustom = authed.has_custom_name === 1;

    if (req.displayName !== undefined) {
      const validation = validateUsername(req.displayName);
      if (!validation.ok) {
        return { ok: false, status: 400, error: validation.message, reason: validation.reason };
      }
      if (
        validation.normalized !== authed.display_name &&
        !this.checkRenameRateLimit(authed.player_id, now)
      ) {
        return {
          ok: false,
          status: 429,
          error: 'Too many username changes. Please wait a few minutes.',
        };
      }
      nextName = validation.normalized;
      nextHasCustom = true;
    }

    const nextFighter =
      typeof req.fighter === 'string' && req.fighter.trim()
        ? req.fighter.trim().slice(0, 32)
        : authed.fighter;

    const nextWardrobeJson =
      req.wardrobe !== undefined
        ? req.wardrobe
          ? JSON.stringify(sanitizeFrozenWardrobe(req.wardrobe))
          : null
        : authed.wardrobe_json;

    this.ctx.storage.sql.exec(
      `UPDATE profiles
       SET display_name = ?, has_custom_name = ?, fighter = ?, wardrobe_json = ?, updated_at = ?
       WHERE player_id = ?`,
      nextName,
      nextHasCustom ? 1 : 0,
      nextFighter,
      nextWardrobeJson,
      now,
      authed.player_id,
    );

    const wardrobe = parseStoredWardrobe(nextWardrobeJson);
    return {
      ok: true,
      profile: {
        playerId: authed.player_id,
        displayName: nextName,
        hasCustomName: nextHasCustom,
        fighter: nextFighter,
        ...(wardrobe ? { wardrobe } : {}),
        friendCode: authed.friend_code,
        createdAt: authed.created_at,
        updatedAt: now,
      },
    };
  }

  async listFriends(
    bearerToken?: string | null,
  ): Promise<{ ok: true; friends: SocialFriendEntry[] } | { ok: false; status: number; error: string }> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };

    const rows = this.ctx.storage.sql
      .exec<FriendJoinRow>(
        `SELECT p.player_id, p.display_name, p.has_custom_name, p.fighter, p.wardrobe_json, p.friend_code, f.paired_at
         FROM friendships f
         INNER JOIN profiles p ON p.player_id = CASE WHEN f.player_a = ? THEN f.player_b ELSE f.player_a END
         WHERE f.player_a = ? OR f.player_b = ?
         ORDER BY f.paired_at DESC`,
        authed.player_id,
        authed.player_id,
        authed.player_id,
      )
      .toArray();

    return {
      ok: true,
      friends: rows.map(r => {
        const wardrobe = parseStoredWardrobe(r.wardrobe_json);
        return {
          playerId: r.player_id,
          displayName: safeDisplayNameForViewer(r.display_name),
          hasCustomName: r.has_custom_name === 1,
          fighter: r.fighter,
          ...(wardrobe ? { wardrobe } : {}),
          friendCode: r.friend_code,
          pairedAt: r.paired_at,
        };
      }),
    };
  }

  async pairFriend(
    rawFriendCode: string,
    bearerToken?: string | null,
  ): Promise<{ ok: true; data: PairFriendResponse } | { ok: false; status: number; error: string }> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };

    const code = normalizeFriendCode(rawFriendCode);
    if (!code) return { ok: false, status: 400, error: 'Invalid 6-character friend code.' };

    const targetRows = this.ctx.storage.sql
      .exec<ProfileRow>(`SELECT * FROM profiles WHERE friend_code = ? LIMIT 1`, code)
      .toArray();
    const target = targetRows[0];
    if (!target) return { ok: false, status: 404, error: 'No player found with that friend code.' };
    if (target.player_id === authed.player_id) {
      return { ok: false, status: 400, error: 'You cannot add your own friend code.' };
    }

    const [a, b] = canonicalPair(authed.player_id, target.player_id);
    const existing = this.ctx.storage.sql
      .exec<{ paired_at: number }>(
        `SELECT paired_at FROM friendships WHERE player_a = ? AND player_b = ? LIMIT 1`,
        a,
        b,
      )
      .toArray();

    const now = existing[0]?.paired_at ?? Date.now();
    const alreadyFriends = existing.length > 0;
    if (!alreadyFriends) {
      this.ctx.storage.sql.exec(
        `INSERT INTO friendships (player_a, player_b, paired_at) VALUES (?, ?, ?)`,
        a,
        b,
        now,
      );
    }

    const targetWardrobe = parseStoredWardrobe(target.wardrobe_json);
    return {
      ok: true,
      data: {
        alreadyFriends,
        friend: {
          playerId: target.player_id,
          displayName: safeDisplayNameForViewer(target.display_name),
          hasCustomName: target.has_custom_name === 1,
          fighter: target.fighter,
          ...(targetWardrobe ? { wardrobe: targetWardrobe } : {}),
          friendCode: target.friend_code,
          pairedAt: now,
        },
      },
    };
  }

  async removeFriend(
    friendPlayerId: string,
    bearerToken?: string | null,
  ): Promise<{ ok: true; removed: boolean } | { ok: false; status: number; error: string }> {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };
    if (!friendPlayerId || typeof friendPlayerId !== 'string') {
      return { ok: false, status: 400, error: 'Missing friend id.' };
    }

    const [a, b] = canonicalPair(authed.player_id, friendPlayerId.trim());
    const existed = this.ctx.storage.sql
      .exec<{ player_a: string }>(`SELECT player_a FROM friendships WHERE player_a = ? AND player_b = ?`, a, b)
      .toArray().length > 0;
    this.ctx.storage.sql.exec(`DELETE FROM friendships WHERE player_a = ? AND player_b = ?`, a, b);
    return { ok: true, removed: existed };
  }

  async submitRun(
    req: SubmitRunRequest,
    bearerToken?: string | null,
  ): Promise<
    { ok: true; data: SubmitRunResponse; deduped?: boolean } | { ok: false; status: number; error: string }
  > {
    const authed = await this.authenticate(bearerToken);
    if (!authed) return { ok: false, status: 401, error: 'Unauthorized' };

    if (!isValidScope(req.scope)) {
      return { ok: false, status: 400, error: 'Invalid leaderboard scope.' };
    }
    const scope = req.scope.trim();
    const mode: SocialRunMode = req.mode === 'summit' ? 'summit' : 'adventure';
    const seed = clampInt(req.seed, 1, 0x7fffffff);
    const stats = sanitizeStats(req.stats);
    const build = sanitizeBuild(req.build);
    const paceTrace = sanitizePaceTrace(req.paceTrace);

    const clientRunId =
      typeof req.clientRunId === 'string' && req.clientRunId.trim().length > 0
        ? req.clientRunId.trim().slice(0, 80)
        : null;

    let replayId: string;
    let deduped = false;

    if (clientRunId) {
      const existing = this.ctx.storage.sql
        .exec<{ replay_id: string }>(
          `SELECT replay_id FROM runs WHERE player_id = ? AND client_run_id = ? LIMIT 1`,
          authed.player_id,
          clientRunId,
        )
        .toArray()[0];
      if (existing) {
        replayId = existing.replay_id;
        deduped = true;
      } else {
        replayId = this.allocateUniqueReplayId();
      }
    } else {
      replayId = this.allocateUniqueReplayId();
    }

    if (!deduped) {
      let replayBundleJson: string | null = null;
      let hasRecording = 0;
      if (
        req.replayBundle &&
        typeof req.replayBundle === 'object' &&
        typeof req.replayBundle.recordingJson === 'string' &&
        req.replayBundle.recordingJson.length > 0
      ) {
        const sanitizedBundle: SocialReplayBundle = {
          recordingJson: req.replayBundle.recordingJson,
          ...(typeof req.replayBundle.saveSnapshotJson === 'string'
            ? { saveSnapshotJson: req.replayBundle.saveSnapshotJson }
            : {}),
          ...(typeof req.replayBundle.levelSnapshotJson === 'string'
            ? { levelSnapshotJson: req.replayBundle.levelSnapshotJson }
            : {}),
        };
        const serialized = JSON.stringify(sanitizedBundle);
        if (serialized.length <= SOCIAL_MAX_RECORDING_BYTES) {
          replayBundleJson = serialized;
          hasRecording = 1;
        }
      }

      let appearanceJson: string | null = null;
      const cleanAppearance = sanitizeFrozenAppearance(req.appearance, build.fighter);
      if (cleanAppearance) {
        const serializedAppearance = JSON.stringify(cleanAppearance);
        if (serializedAppearance.length <= SOCIAL_MAX_APPEARANCE_BYTES) {
          appearanceJson = serializedAppearance;
        } else {
          // Strip weapon metadata first so frozen wardrobe cosmetics still fit comfortably
          const compact: FrozenAppearanceSnapshot = {
            v: 1,
            fighter: cleanAppearance.fighter,
            ...(cleanAppearance.rigId ? { rigId: cleanAppearance.rigId } : {}),
            wardrobe: cleanAppearance.wardrobe,
          };
          const compactSerialized = JSON.stringify(compact);
          if (compactSerialized.length <= SOCIAL_MAX_APPEARANCE_BYTES) {
            appearanceJson = compactSerialized;
          }
        }
      }

      const appVersion =
        typeof req.appVersion === 'string' && req.appVersion.trim()
          ? req.appVersion.trim().slice(0, 24)
          : null;
      const balanceEra =
        typeof req.balanceEra === 'string' && req.balanceEra.trim()
          ? req.balanceEra.trim().slice(0, 24)
          : null;

      const now = Date.now();

      this.ctx.storage.sql.exec(
        `INSERT INTO runs (
          replay_id, scope, mode, player_id, seed,
          dpm, clear_ms, biggest_hit, total_damage, matches, mistakes, stars, victory,
          floors_cleared, act, ascension,
          build_json, pace_trace_json, appearance_json, client_run_id, app_version, balance_era,
          replay_bundle_json, has_recording, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        replayId,
        scope,
        mode,
        authed.player_id,
        seed,
        stats.dpm,
        stats.clearMs,
        stats.biggestHit,
        stats.totalDamage,
        stats.matches,
        stats.mistakes,
        stats.stars,
        stats.victory ? 1 : 0,
        stats.floorsCleared ?? null,
        stats.act ?? null,
        stats.ascension ?? null,
        JSON.stringify(build),
        JSON.stringify(paceTrace),
        appearanceJson,
        clientRunId,
        appVersion,
        balanceEra,
        replayBundleJson,
        hasRecording,
        now,
      );
    }

    const friendSet = this.getFriendIdSet(authed.player_id);
    const friendFilter = [authed.player_id, ...friendSet];

    const findRank = (rows: readonly RunJoinRow[]): number | null => {
      const idx = rows.findIndex(r => r.player_id === authed.player_id);
      return idx >= 0 ? idx + 1 : null;
    };

    const globalDpm = this.queryRankedRows(scope, 'dpm', null);
    const globalFastest = this.queryRankedRows(scope, 'fastest', null);
    const globalHit = this.queryRankedRows(scope, 'biggest_hit', null);

    const friendsDpm = this.queryRankedRows(scope, 'dpm', friendFilter);
    const friendsFastest = this.queryRankedRows(scope, 'fastest', friendFilter);
    const friendsHit = this.queryRankedRows(scope, 'biggest_hit', friendFilter);

    // Pick rival summary: explicit challengedReplayId first, else nearest friend on this scope.
    let rival: SocialRivalSummary | null = null;
    const challengedId = normalizeReplayId(req.challengedReplayId);
    if (challengedId) {
      const cRows = this.ctx.storage.sql
        .exec<RunJoinRow>(
          `SELECT r.*, p.display_name, p.has_custom_name, p.fighter AS player_fighter, p.friend_code
           FROM runs r INNER JOIN profiles p ON p.player_id = r.player_id
           WHERE r.replay_id = ? LIMIT 1`,
          challengedId,
        )
        .toArray();
      if (cRows[0] && cRows[0].player_id !== authed.player_id) {
        const entry = rowToLeaderboardEntry(cRows[0], 1, authed.player_id, friendSet);
        rival = {
          entry,
          relation: 'challenged',
          dpmDelta: stats.dpm - entry.stats.dpm,
          clearMsDelta: stats.clearMs - entry.stats.clearMs,
          biggestHitDelta: stats.biggestHit - entry.stats.biggestHit,
        };
      }
    }

    if (!rival && friendSet.size > 0) {
      const selfIdx = friendsDpm.findIndex(r => r.player_id === authed.player_id);
      // Prefer friend ranked immediately ahead; otherwise immediately behind.
      let rivalIdx = -1;
      let relation: 'ahead' | 'behind' = 'ahead';
      if (selfIdx > 0) {
        rivalIdx = selfIdx - 1;
        relation = 'ahead';
      } else if (selfIdx === 0 && friendsDpm.length > 1) {
        rivalIdx = 1;
        relation = 'behind';
      }
      if (rivalIdx >= 0) {
        const rRow = friendsDpm[rivalIdx];
        const entry = rowToLeaderboardEntry(rRow, rivalIdx + 1, authed.player_id, friendSet);
        rival = {
          entry,
          relation,
          dpmDelta: stats.dpm - entry.stats.dpm,
          clearMsDelta: stats.clearMs - entry.stats.clearMs,
          biggestHitDelta: stats.biggestHit - entry.stats.biggestHit,
        };
      }
    }

    return {
      ok: true,
      deduped,
      data: {
        replayId,
        scope,
        ranks: {
          global: {
            dpm: findRank(globalDpm),
            fastest: findRank(globalFastest),
            biggest_hit: findRank(globalHit),
          },
          friends: {
            dpm: findRank(friendsDpm),
            fastest: findRank(friendsFastest),
            biggest_hit: findRank(friendsHit),
          },
        },
        friendCount: friendSet.size,
        rival,
      },
    };
  }

  async getLeaderboard(
    params: {
      scope: string;
      metric?: string | null;
      view?: string | null;
      limit?: number;
    },
    bearerToken?: string | null,
  ): Promise<{ ok: true; data: LeaderboardResponse } | { ok: false; status: number; error: string }> {
    if (!isValidScope(params.scope)) {
      return { ok: false, status: 400, error: 'Invalid leaderboard scope.' };
    }
    const scope = params.scope.trim();
    const metric: SocialMetric = isValidSocialMetric(params.metric) ? params.metric : 'dpm';
    const view: SocialAudience = isValidSocialAudience(params.view) ? params.view : 'global';
    const rawLimit =
      typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 25;
    const limit = clampInt(rawLimit, 1, SOCIAL_MAX_LEADERBOARD_LIMIT);

    const authed = await this.authenticate(bearerToken);
    const viewerId = authed?.player_id ?? null;
    const friendSet = viewerId ? this.getFriendIdSet(viewerId) : new Set<string>();

    let playerFilter: string[] | null = null;
    if (view === 'friends') {
      if (!viewerId) {
        return {
          ok: true,
          data: {
            scope,
            metric,
            view,
            entries: [],
            selfEntry: null,
            totalCount: 0,
            friendCount: 0,
          },
        };
      }
      playerFilter = [viewerId, ...friendSet];
    }

    const allRows = this.queryRankedRows(scope, metric, playerFilter);
    const topEntries = allRows
      .slice(0, limit)
      .map((row, i) => rowToLeaderboardEntry(row, i + 1, viewerId, friendSet));

    let selfEntry: SocialLeaderboardEntry | null = null;
    if (viewerId) {
      const selfIdx = allRows.findIndex(r => r.player_id === viewerId);
      if (selfIdx >= 0) {
        selfEntry = rowToLeaderboardEntry(allRows[selfIdx], selfIdx + 1, viewerId, friendSet);
      }
    }

    return {
      ok: true,
      data: {
        scope,
        metric,
        view,
        entries: topEntries,
        selfEntry,
        totalCount: allRows.length,
        friendCount: friendSet.size,
      },
    };
  }

  async getReplay(
    rawReplayId: string,
  ): Promise<{ ok: true; data: SocialReplayResponse } | { ok: false; status: number; error: string }> {
    const replayId = normalizeReplayId(rawReplayId);
    if (!replayId) return { ok: false, status: 400, error: 'Invalid replay id.' };

    const rows = this.ctx.storage.sql
      .exec<RunReplayJoinRow>(
        `SELECT r.*, p.display_name, p.has_custom_name, p.fighter AS player_fighter, p.friend_code
         FROM runs r
         INNER JOIN profiles p ON p.player_id = r.player_id
         WHERE r.replay_id = ?
         LIMIT 1`,
        replayId,
      )
      .toArray();
    const row = rows[0];
    if (!row) return { ok: false, status: 404, error: 'Replay not found.' };

    const build = safeParse<SocialBuildSnapshot>(row.build_json, {
      fighter: row.player_fighter || 'Orange Tabby',
      weapons: [],
      skillNodes: [],
    });
    const paceTrace = safeParse<PaceTracePoint[]>(row.pace_trace_json, []);
    const replayBundle = safeParse<SocialReplayBundle | null>(row.replay_bundle_json ?? null, null);
    const fighter = build.fighter || row.player_fighter || 'Orange Tabby';
    const appearance = parseStoredAppearance(row.appearance_json, fighter);

    return {
      ok: true,
      data: {
        replayId: row.replay_id,
        scope: row.scope,
        mode: row.mode === 'summit' ? 'summit' : 'adventure',
        playerId: row.player_id,
        displayName: safeDisplayNameForViewer(row.display_name),
        hasCustomName: row.has_custom_name === 1,
        fighter,
        appearance,
        friendCode: row.friend_code,
        seed: row.seed,
        stats: {
          dpm: row.dpm,
          clearMs: row.clear_ms,
          biggestHit: row.biggest_hit,
          totalDamage: row.total_damage,
          matches: row.matches,
          mistakes: row.mistakes,
          stars: row.stars,
          victory: row.victory === 1,
          ...(row.floors_cleared !== null ? { floorsCleared: row.floors_cleared } : {}),
          ...(row.act !== null ? { act: row.act } : {}),
          ...(row.ascension !== null ? { ascension: row.ascension } : {}),
        },
        build,
        paceTrace,
        hasRecording: row.has_recording === 1,
        replayBundle,
        createdAt: row.created_at,
        ...(row.app_version ? { appVersion: row.app_version } : {}),
        ...(row.balance_era ? { balanceEra: row.balance_era } : {}),
      },
    };
  }

  private async resolveFeedbackIdentity(
    token: string | null | undefined,
    rawPlayerCode: string | null | undefined,
  ): Promise<{ playerId: string; playerCode: string; defaultAuthorName: string } | null> {
    const profile = await this.authenticate(token);
    const cleanedCode = sanitizeFeedbackPlayerCode(rawPlayerCode);
    if (profile) {
      return {
        playerId: profile.player_id,
        playerCode: cleanedCode || profile.friend_code,
        defaultAuthorName: profile.display_name,
      };
    }
    if (cleanedCode.length >= 4) {
      return {
        playerId: `code:${cleanedCode}`,
        playerCode: cleanedCode,
        defaultAuthorName: cleanedCode,
      };
    }
    return null;
  }

  private loadHistoryForFeedback(feedbackId: string): FeedbackLedgerEntry[] {
    const rows = this.ctx.storage.sql
      .exec<ItemFeedbackHistoryRow>(
        `SELECT * FROM item_feedback_history WHERE feedback_id = ? ORDER BY round_num ASC`,
        feedbackId,
      )
      .toArray();
    return rows.map(rowToHistoryEntry);
  }

  private loadHistoryMap(feedbackIds: readonly string[]): Map<string, FeedbackLedgerEntry[]> {
    const map = new Map<string, FeedbackLedgerEntry[]>();
    if (feedbackIds.length === 0) return map;
    // Chunk IN clauses cleanly to stay well below SQLite's bind parameter limit
    const CHUNK = 200;
    for (let i = 0; i < feedbackIds.length; i += CHUNK) {
      const slice = feedbackIds.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(', ');
      const rows = this.ctx.storage.sql
        .exec<ItemFeedbackHistoryRow>(
          `SELECT * FROM item_feedback_history
           WHERE feedback_id IN (${placeholders})
           ORDER BY round_num ASC`,
          ...slice,
        )
        .toArray();
      for (const row of rows) {
        const list = map.get(row.feedback_id) ?? [];
        list.push(rowToHistoryEntry(row));
        map.set(row.feedback_id, list);
      }
    }
    return map;
  }

  private archiveAddressedRow(
    row: ItemFeedbackRow,
    agentReply: string,
    resolvedInVersion: string,
    resolvedAt: number,
    updateLatestIfAlreadyAddressed: boolean,
  ): void {
    const latest = this.ctx.storage.sql
      .exec<{ id: string; round_num: number }>(
        `SELECT id, round_num FROM item_feedback_history
         WHERE feedback_id = ?
         ORDER BY round_num DESC
         LIMIT 1`,
        row.id,
      )
      .toArray()[0];

    if (updateLatestIfAlreadyAddressed && latest) {
      this.ctx.storage.sql.exec(
        `UPDATE item_feedback_history
         SET agent_reply = ?, resolved_in_version = ?, resolved_at = ?
         WHERE id = ?`,
        agentReply,
        resolvedInVersion,
        resolvedAt,
        latest.id,
      );
      return;
    }

    const nextRound = (latest?.round_num ?? 0) + 1;
    this.ctx.storage.sql.exec(
      `INSERT INTO item_feedback_history (
        id, feedback_id, player_id, target_type, target_id,
        round_num, verdict, tags_json, note, copy_snapshot,
        app_version, balance_era, submitted_at,
        agent_reply, resolved_in_version, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      generateId(),
      row.id,
      row.player_id,
      row.target_type,
      row.target_id,
      nextRound,
      row.verdict,
      row.tags_json,
      row.note,
      row.copy_snapshot,
      row.app_version,
      row.balance_era,
      row.updated_at,
      agentReply,
      resolvedInVersion,
      resolvedAt,
    );
  }

  async upsertFeedback(
    body: SubmitItemFeedbackRequest,
    token?: string | null,
  ): Promise<{ ok: true; entry: ItemFeedbackEntry; created: boolean } | { ok: false; status: number; error: string }> {
    if (!body || !isValidFeedbackTargetType(body.targetType)) {
      return { ok: false, status: 400, error: 'Invalid targetType.' };
    }
    const targetId = sanitizeFeedbackTargetId(body.targetId);
    if (!targetId) {
      return { ok: false, status: 400, error: 'Missing targetId.' };
    }
    if (!isValidFeedbackVerdict(body.verdict)) {
      return { ok: false, status: 400, error: 'Invalid verdict.' };
    }

    const identity = await this.resolveFeedbackIdentity(token, body.playerCode);
    if (!identity) {
      return { ok: false, status: 401, error: 'Provide a social bearer token or valid playerCode.' };
    }

    const cleanedCode = sanitizeFeedbackPlayerCode(body.playerCode);
    const rawTargetName = sanitizeFeedbackText(body.targetName, 80);
    const targetName = rawTargetName || targetId;
    const parentId = sanitizeFeedbackTargetId(body.parentId);
    const authorName = sanitizeFeedbackAuthorName(body.authorName, identity.defaultAuthorName);
    const tags = sanitizeFeedbackTags(body.tags);
    const note = sanitizeFeedbackText(body.note, FEEDBACK_MAX_NOTE_LENGTH);
    const copySnapshot = sanitizeFeedbackText(body.copySnapshot, FEEDBACK_MAX_SNAPSHOT_LENGTH);
    const appVersion = sanitizeFeedbackText(body.appVersion, 24);
    const balanceEra = sanitizeFeedbackText(body.balanceEra, 24);
    const fightContext = sanitizeFightContext(body.fightContext);
    const fightContextJson = fightContext ? JSON.stringify(fightContext) : null;
    const now = Date.now();

    let existing = this.ctx.storage.sql
      .exec<ItemFeedbackRow>(
        `SELECT * FROM item_feedback WHERE player_id = ? AND target_type = ? AND target_id = ? LIMIT 1`,
        identity.playerId,
        body.targetType,
        targetId,
      )
      .toArray()[0];

    // If an authenticated user previously submitted feedback before minting a social profile
    // (stored under `code:<playerCode>`), adopt and update that row instead of creating a duplicate.
    let migratingFromCode = false;
    if (!existing && cleanedCode.length >= 4 && !identity.playerId.startsWith('code:')) {
      existing = this.ctx.storage.sql
        .exec<ItemFeedbackRow>(
          `SELECT * FROM item_feedback WHERE player_id = ? AND target_type = ? AND target_id = ? LIMIT 1`,
          `code:${cleanedCode}`,
          body.targetType,
          targetId,
        )
        .toArray()[0];
      if (existing) migratingFromCode = true;
    }

    if (existing) {
      // Safeguard: if an older addressed row predated the ledger table, preserve it before starting a new round
      if (existing.status === 'addressed') {
        const existingHistory = this.loadHistoryForFeedback(existing.id);
        if (existingHistory.length === 0) {
          this.archiveAddressedRow(
            existing,
            existing.agent_reply || '',
            existing.resolved_in_version || '',
            existing.updated_at,
            false,
          );
        }
      }

      const wasClosed = existing.status !== 'open';
      this.ctx.storage.sql.exec(
        `UPDATE item_feedback
         SET player_id = ?,
             target_name = ?,
             parent_id = ?,
             player_code = ?,
             author_name = ?,
             verdict = ?,
             tags_json = ?,
             note = ?,
             copy_snapshot = ?,
             app_version = ?,
             balance_era = ?,
             fight_context_json = COALESCE(?, fight_context_json),
             status = 'open',
             agent_reply = ?,
             resolved_in_version = ?,
             updated_at = ?
         WHERE id = ?`,
        identity.playerId,
        rawTargetName || existing.target_name || targetId,
        parentId || existing.parent_id,
        identity.playerCode,
        authorName,
        body.verdict,
        JSON.stringify(tags),
        note,
        copySnapshot || existing.copy_snapshot,
        appVersion || existing.app_version,
        balanceEra || existing.balance_era,
        fightContextJson,
        wasClosed ? null : existing.agent_reply,
        wasClosed ? null : existing.resolved_in_version,
        now,
        existing.id,
      );
      if (migratingFromCode) {
        this.ctx.storage.sql.exec(
          `UPDATE item_feedback_history SET player_id = ? WHERE feedback_id = ?`,
          identity.playerId,
          existing.id,
        );
      }
      const updated = this.ctx.storage.sql
        .exec<ItemFeedbackRow>(`SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, existing.id)
        .toArray()[0];
      const history = this.loadHistoryForFeedback(updated.id);
      return { ok: true, entry: rowToItemFeedback(updated, history), created: false };
    }

    const id = generateId();
    this.ctx.storage.sql.exec(
      `INSERT INTO item_feedback (
        id, target_type, target_id, target_name, parent_id,
        player_id, player_code, author_name,
        verdict, tags_json, note, copy_snapshot,
        app_version, balance_era, fight_context_json,
        status, agent_reply, resolved_in_version,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL, NULL, ?, ?)`,
      id,
      body.targetType,
      targetId,
      targetName,
      parentId,
      identity.playerId,
      identity.playerCode,
      authorName,
      body.verdict,
      JSON.stringify(tags),
      note,
      copySnapshot,
      appVersion,
      balanceEra,
      fightContextJson,
      now,
      now,
    );

    const inserted = this.ctx.storage.sql
      .exec<ItemFeedbackRow>(`SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, id)
      .toArray()[0];
    return { ok: true, entry: rowToItemFeedback(inserted), created: true };
  }

  async listMyFeedback(
    token?: string | null,
    rawPlayerCode?: string | null,
  ): Promise<{ ok: true; data: ListMyFeedbackResponse } | { ok: false; status: number; error: string }> {
    const identity = await this.resolveFeedbackIdentity(token, rawPlayerCode);
    if (!identity) {
      return { ok: false, status: 401, error: 'Provide a social bearer token or valid playerCode.' };
    }

    const cleanedCode = sanitizeFeedbackPlayerCode(rawPlayerCode);
    const rows =
      cleanedCode.length >= 4 && !identity.playerId.startsWith('code:')
        ? this.ctx.storage.sql
            .exec<ItemFeedbackRow>(
              `SELECT * FROM item_feedback
               WHERE player_id = ? OR player_id = ?
               ORDER BY updated_at DESC
               LIMIT 1000`,
              identity.playerId,
              `code:${cleanedCode}`,
            )
            .toArray()
        : this.ctx.storage.sql
            .exec<ItemFeedbackRow>(
              `SELECT * FROM item_feedback
               WHERE player_id = ?
               ORDER BY updated_at DESC
               LIMIT 1000`,
              identity.playerId,
            )
            .toArray();

    const historyMap = this.loadHistoryMap(rows.map(r => r.id));
    return {
      ok: true,
      data: {
        entries: rows.map(r => rowToItemFeedback(r, historyMap.get(r.id))),
        playerId: identity.playerId,
      },
    };
  }

  async deleteMyFeedback(
    rawTargetType: string,
    rawTargetId: string,
    token?: string | null,
    rawPlayerCode?: string | null,
  ): Promise<{ ok: true; removed: boolean } | { ok: false; status: number; error: string }> {
    if (!isValidFeedbackTargetType(rawTargetType)) {
      return { ok: false, status: 400, error: 'Invalid targetType.' };
    }
    const targetId = sanitizeFeedbackTargetId(rawTargetId);
    if (!targetId) {
      return { ok: false, status: 400, error: 'Invalid targetId.' };
    }
    const identity = await this.resolveFeedbackIdentity(token, rawPlayerCode);
    if (!identity) {
      return { ok: false, status: 401, error: 'Provide a social bearer token or valid playerCode.' };
    }

    const cleanedCode = sanitizeFeedbackPlayerCode(rawPlayerCode);
    const existing =
      cleanedCode.length >= 4 && !identity.playerId.startsWith('code:')
        ? this.ctx.storage.sql
            .exec<{ id: string }>(
              `SELECT id FROM item_feedback
               WHERE (player_id = ? OR player_id = ?) AND target_type = ? AND target_id = ?`,
              identity.playerId,
              `code:${cleanedCode}`,
              rawTargetType,
              targetId,
            )
            .toArray()
        : this.ctx.storage.sql
            .exec<{ id: string }>(
              `SELECT id FROM item_feedback
               WHERE player_id = ? AND target_type = ? AND target_id = ?`,
              identity.playerId,
              rawTargetType,
              targetId,
            )
            .toArray();

    for (const row of existing) {
      this.ctx.storage.sql.exec(`DELETE FROM item_feedback_history WHERE feedback_id = ?`, row.id);
      this.ctx.storage.sql.exec(`DELETE FROM item_feedback WHERE id = ?`, row.id);
    }
    return { ok: true, removed: existing.length > 0 };
  }

  async listFeedback(params: {
    status?: string | null;
    verdict?: string | null;
    targetType?: string | null;
    targetId?: string | null;
    author?: string | null;
    era?: string | null;
    since?: number;
    limit?: number;
  }): Promise<{ ok: true; data: ListItemFeedbackResponse }> {
    const clauses: string[] = [];
    const args: SqlStorageValue[] = [];

    if (params.status && params.status !== 'all' && isValidFeedbackStatus(params.status)) {
      clauses.push('status = ?');
      args.push(params.status);
    }
    if (params.verdict && params.verdict !== 'all' && isValidFeedbackVerdict(params.verdict)) {
      clauses.push('verdict = ?');
      args.push(params.verdict);
    }
    if (params.targetType && params.targetType !== 'all' && isValidFeedbackTargetType(params.targetType)) {
      clauses.push('target_type = ?');
      args.push(params.targetType);
    }
    const cleanTargetId = sanitizeFeedbackTargetId(params.targetId);
    if (cleanTargetId) {
      clauses.push('target_id = ?');
      args.push(cleanTargetId);
    }
    if (params.era && params.era.trim()) {
      clauses.push('balance_era = ?');
      args.push(params.era.trim().slice(0, 24));
    }
    if (typeof params.since === 'number' && Number.isFinite(params.since) && params.since > 0) {
      clauses.push('updated_at >= ?');
      args.push(Math.round(params.since));
    }
    const authorFilter = typeof params.author === 'string' ? params.author.trim().toLowerCase() : '';
    if (authorFilter) {
      clauses.push('(LOWER(author_name) LIKE ? OR LOWER(player_code) = ?)');
      args.push(`%${authorFilter}%`, authorFilter);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rawLimit =
      typeof params.limit === 'number' && Number.isFinite(params.limit) ? params.limit : 500;
    const limit = clampInt(rawLimit, 1, 1000);
    const rows = this.ctx.storage.sql
      .exec<ItemFeedbackRow>(
        `SELECT * FROM item_feedback ${where} ORDER BY updated_at DESC LIMIT ?`,
        ...args,
        limit,
      )
      .toArray();

    const historyMap = this.loadHistoryMap(rows.map(r => r.id));
    const entries = rows.map(r => rowToItemFeedback(r, historyMap.get(r.id)));

    // Aggregate per item so CLI & dashboards can spot consensus at a glance
    const aggMap = new Map<
      string,
      {
        targetType: FeedbackTargetType;
        targetId: string;
        targetName: string;
        total: number;
        love: number;
        ok: number;
        needsWork: number;
        deleteVotes: number;
        openCount: number;
        tagCounts: Map<FeedbackTagId, number>;
      }
    >();

    for (const e of entries) {
      const key = `${e.targetType}:${e.targetId}`;
      let agg = aggMap.get(key);
      if (!agg) {
        agg = {
          targetType: e.targetType,
          targetId: e.targetId,
          targetName: e.targetName,
          total: 0,
          love: 0,
          ok: 0,
          needsWork: 0,
          deleteVotes: 0,
          openCount: 0,
          tagCounts: new Map(),
        };
        aggMap.set(key, agg);
      }
      agg.total += 1;
      if (e.verdict === 'love') agg.love += 1;
      else if (e.verdict === 'ok') agg.ok += 1;
      else if (e.verdict === 'needs_work') agg.needsWork += 1;
      else if (e.verdict === 'delete') agg.deleteVotes += 1;
      if (e.status === 'open') agg.openCount += 1;
      for (const t of e.tags) {
        agg.tagCounts.set(t, (agg.tagCounts.get(t) ?? 0) + 1);
      }
    }

    const aggregates: ItemFeedbackAggregate[] = Array.from(aggMap.values())
      .map(a => ({
        targetType: a.targetType,
        targetId: a.targetId,
        targetName: a.targetName,
        total: a.total,
        love: a.love,
        ok: a.ok,
        needsWork: a.needsWork,
        deleteVotes: a.deleteVotes,
        openCount: a.openCount,
        topTags: Array.from(a.tagCounts.entries())
          .sort((x, y) => y[1] - x[1])
          .slice(0, 4)
          .map(([tag]) => tag),
      }))
      .sort((a, b) => b.deleteVotes * 5 + b.needsWork * 3 + b.total - (a.deleteVotes * 5 + a.needsWork * 3 + a.total));

    return {
      ok: true,
      data: {
        entries,
        aggregates,
        totalCount: entries.length,
      },
    };
  }

  async resolveFeedback(
    id: string,
    body: ResolveItemFeedbackRequest,
    adminKey?: string | null,
  ): Promise<{ ok: true; entry: ItemFeedbackEntry } | { ok: false; status: number; error: string }> {
    const expectedKey = (this.env.FEEDBACK_ADMIN_KEY || '').trim();
    if (!expectedKey) {
      return { ok: false, status: 503, error: 'FEEDBACK_ADMIN_KEY is not configured on Worker.' };
    }
    const provided = (adminKey || '').trim();
    if (!provided || !constantTimeEqual(provided, expectedKey)) {
      return { ok: false, status: 401, error: 'Unauthorized admin key.' };
    }

    const cleanId = sanitizeFeedbackText(id, 80);
    if (!cleanId) return { ok: false, status: 400, error: 'Missing feedback id.' };

    const existing = this.ctx.storage.sql
      .exec<ItemFeedbackRow>(`SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, cleanId)
      .toArray()[0];
    if (!existing) {
      return { ok: false, status: 404, error: 'Feedback entry not found.' };
    }

    const nextStatus: FeedbackStatus =
      body.status && isValidFeedbackStatus(body.status) ? body.status : 'addressed';
    const agentReply =
      body.agentReply !== undefined
        ? sanitizeFeedbackText(body.agentReply, FEEDBACK_MAX_REPLY_LENGTH) || null
        : existing.agent_reply;
    const resolvedInVersion =
      body.resolvedInVersion !== undefined
        ? sanitizeFeedbackText(body.resolvedInVersion, 24) || null
        : existing.resolved_in_version;
    const now = Date.now();
    const wasAlreadyAddressed = existing.status === 'addressed';

    this.ctx.storage.sql.exec(
      `UPDATE item_feedback
       SET status = ?, agent_reply = ?, resolved_in_version = ?, updated_at = ?
       WHERE id = ?`,
      nextStatus,
      agentReply,
      resolvedInVersion,
      now,
      cleanId,
    );

    if (nextStatus === 'addressed') {
      this.archiveAddressedRow(
        existing,
        agentReply ?? '',
        resolvedInVersion ?? '',
        now,
        wasAlreadyAddressed,
      );
    }

    const updated = this.ctx.storage.sql
      .exec<ItemFeedbackRow>(`SELECT * FROM item_feedback WHERE id = ? LIMIT 1`, cleanId)
      .toArray()[0];
    const history = this.loadHistoryForFeedback(updated.id);
    return { ok: true, entry: rowToItemFeedback(updated, history) };
  }
}
