import { DurableObject } from 'cloudflare:workers';
import {
  COOP_CAGE_RESCUE_SETS,
  COOP_DEFAULT_MAX_HEARTS,
  COOP_DEFAULT_PARRY_STAGGER_MS,
  COOP_MAX_FIGHT_TIMER_MS,
  COOP_MAX_PLAYERS,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  COOP_PERFECT_PARRY_STAGGER_MS,
  COOP_RECONNECT_GRACE_MS,
  COOP_REVIVE_HEARTS,
  COOP_ROOM_IDLE_TTL_MS,
  createEmptySynergyCounters,
  defaultNextPhaseAfterBarrier,
  isCoopRoomMode,
  mapNodeKindToPhase,
  normalizeRoomCode,
  parseClientMessage,
  parseWireFighterName,
  type CoopClientMessage,
  type CoopErrorCode,
  type CoopFighterName,
  type CoopFightSnapshot,
  type CoopPhase,
  type CoopPlayerBuildState,
  type CoopPlayerInfo,
  type CoopRole,
  type CoopRoomMode,
  type CoopRoomSnapshot,
  type CoopServerMessage,
  type CoopThemePackId,
  type CoopWardrobeLoadout,
} from '../../../src/coop/protocol';

export interface Env {
  COOP_ROOM: DurableObjectNamespace<CoopRoom>;
}

/** Reconnect grace window while evaluating mid-fight defeat on heart/move updates (re-checked via DO alarm upon expiry). */
const ACTIVE_FIGHT_DISCONNECT_GRACE_MS = 15_000;

interface SocketAttachment {
  playerId: string;
  sessionToken: string;
  code: string;
}

interface RoomStateRow {
  [key: string]: SqlStorageValue;
  id: number;
  code: string;
  mode: string;
  adventure_level_id: string | null;
  phase: string;
  seed: number;
  ascension: number;
  theme_packs: string;
  act: number;
  floor: number;
  current_node_id: string | null;
  created_at: number;
  updated_at: number;
  seq: number;
  fight_json: string | null;
  node_challenges_json: string | null;
}

interface PlayerRow {
  [key: string]: SqlStorageValue;
  player_id: string;
  role: string;
  name: string;
  fighter: string;
  session_token: string;
  ready: number;
  connected: number;
  last_seen_at: number;
  hearts: number;
  max_hearts: number;
  combo: number;
  caged: number;
  rescue_progress: number;
  rescue_needed: number;
  voted_node_id: string | null;
  phase_ready: number;
  spectating_fight: number;
  joined_order: number;
  build_json: string | null;
  wardrobe_json: string | null;
}

const BARRIER_PHASES: ReadonlySet<CoopPhase> = new Set([
  'preview',
  'reward',
  'shop',
  'campfire',
  'event',
  'treasure',
  'act_clear',
]);

const ALLOWED_BARRIER_NEXT_PHASES: Readonly<Record<CoopPhase, readonly CoopPhase[]>> = {
  lobby: [],
  map: [],
  preview: ['fight'],
  fight: [],
  reward: ['map', 'victory'],
  shop: ['map'],
  campfire: ['map'],
  event: ['map'],
  treasure: ['map'],
  act_clear: ['map', 'victory'],
  victory: [],
  defeat: [],
};

const ALLOWED_MAP_NODE_NEXT_PHASES: ReadonlySet<CoopPhase> = new Set([
  'preview',
  'fight',
  'shop',
  'campfire',
  'event',
  'treasure',
]);

function isSummitBossNodeId(nodeId: string | null): boolean {
  if (!nodeId) return false;
  return /^a\d+-r8-c\d+$/i.test(nodeId) || /(?:^|-)boss(?:$|-)/i.test(nodeId);
}

function generateToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function generateSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return (bytes[0] & 0x7fffffff) || 1;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class CoopRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);

    // Edge-level ping/pong auto-response so idle heartbeats never wake the DO.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));

    ctx.blockConcurrencyWhile(async () => {
      this.initSchema();
    });
  }

  private initSchema(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        code TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'summit',
        adventure_level_id TEXT,
        phase TEXT NOT NULL,
        seed INTEGER NOT NULL,
        ascension INTEGER NOT NULL,
        theme_packs TEXT NOT NULL,
        act INTEGER NOT NULL,
        floor INTEGER NOT NULL,
        current_node_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        seq INTEGER NOT NULL,
        fight_json TEXT,
        node_challenges_json TEXT
      );
      CREATE TABLE IF NOT EXISTS players (
        player_id TEXT PRIMARY KEY,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        fighter TEXT NOT NULL,
        session_token TEXT NOT NULL,
        ready INTEGER NOT NULL,
        connected INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        hearts INTEGER NOT NULL,
        max_hearts INTEGER NOT NULL,
        combo INTEGER NOT NULL,
        caged INTEGER NOT NULL,
        rescue_progress INTEGER NOT NULL,
        rescue_needed INTEGER NOT NULL,
        voted_node_id TEXT,
        phase_ready INTEGER NOT NULL,
        spectating_fight INTEGER NOT NULL DEFAULT 0,
        joined_order INTEGER NOT NULL,
        build_json TEXT,
        wardrobe_json TEXT
      );
    `);

    // Safe forward migrations for already-initialized Durable Objects
    const roomCols = new Set(
      this.ctx.storage.sql
        .exec<{ name: string }>(`PRAGMA table_info(room_state)`)
        .toArray()
        .map(c => c.name),
    );
    if (!roomCols.has('node_challenges_json')) {
      this.ctx.storage.sql.exec(`ALTER TABLE room_state ADD COLUMN node_challenges_json TEXT`);
    }
    if (!roomCols.has('mode')) {
      this.ctx.storage.sql.exec(`ALTER TABLE room_state ADD COLUMN mode TEXT NOT NULL DEFAULT 'summit'`);
    }
    if (!roomCols.has('adventure_level_id')) {
      this.ctx.storage.sql.exec(`ALTER TABLE room_state ADD COLUMN adventure_level_id TEXT`);
    }

    const playerCols = new Set(
      this.ctx.storage.sql
        .exec<{ name: string }>(`PRAGMA table_info(players)`)
        .toArray()
        .map(c => c.name),
    );
    if (!playerCols.has('build_json')) {
      this.ctx.storage.sql.exec(`ALTER TABLE players ADD COLUMN build_json TEXT`);
    }
    if (!playerCols.has('wardrobe_json')) {
      this.ctx.storage.sql.exec(`ALTER TABLE players ADD COLUMN wardrobe_json TEXT`);
    }
    if (!playerCols.has('spectating_fight')) {
      this.ctx.storage.sql.exec(`ALTER TABLE players ADD COLUMN spectating_fight INTEGER NOT NULL DEFAULT 0`);
    }
  }

  // -------------------------------------------------------------------------
  // RPC Methods (called by Worker HTTP router & tests)
  // -------------------------------------------------------------------------

  /**
   * Initialize a brand-new room with the requested 4-char code.
   * Returns `{ initialized: false }` if the room is already occupied so the
   * caller can retry with a fresh code.
   */
  async initRoom(
    rawCode: string,
    rawMode?: CoopRoomMode,
  ): Promise<{ initialized: boolean; code: string; mode: CoopRoomMode }> {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      throw new Error(`Invalid room code: ${rawCode}`);
    }
    const mode: CoopRoomMode = isCoopRoomMode(rawMode) ? rawMode : 'summit';

    const existing = this.getRoomRow();
    const players = this.getPlayerRows();
    if (existing && players.length > 0) {
      return { initialized: false, code: existing.code, mode: this.getRoomMode(existing) };
    }

    const now = Date.now();
    if (!existing) {
      this.ctx.storage.sql.exec(
        `INSERT INTO room_state (
          id, code, mode, adventure_level_id, phase, seed, ascension, theme_packs, act, floor,
          current_node_id, created_at, updated_at, seq, fight_json, node_challenges_json
        ) VALUES (1, ?, ?, NULL, 'lobby', ?, 0, '[]', 1, 1, NULL, ?, ?, 1, NULL, '{}')`,
        code,
        mode,
        generateSeed(),
        now,
        now,
      );
    } else {
      this.ctx.storage.sql.exec(
        `UPDATE room_state
         SET code = ?, mode = ?, adventure_level_id = NULL, phase = 'lobby', seed = ?,
             ascension = 0, theme_packs = '[]', act = 1, floor = 1, current_node_id = NULL,
             created_at = ?, updated_at = ?, seq = 1, fight_json = NULL, node_challenges_json = '{}'
         WHERE id = 1`,
        code,
        mode,
        generateSeed(),
        now,
        now,
      );
    }

    await this.scheduleIdleCleanup(now);
    return { initialized: true, code, mode };
  }

  /** Return the current authoritative room snapshot (or null if uninitialized / cleaned up). */
  async getRoomSnapshot(): Promise<CoopRoomSnapshot | null> {
    const row = this.getRoomRow();
    if (!row) return null;
    return this.buildSnapshot(row, this.getPlayerRows());
  }

  // -------------------------------------------------------------------------
  // HTTP -> WebSocket Upgrade Handler
  // -------------------------------------------------------------------------

  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get('Upgrade');
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== 'websocket') {
      return Response.json(
        { error: 'Expected WebSocket upgrade request.' },
        { status: 426 },
      );
    }

    const url = new URL(request.url);
    const match = /^\/room\/([^/]+)\/ws\/?$/i.exec(url.pathname);
    let rawCode: string | null = url.searchParams.get('code');
    if (match) {
      try {
        rawCode = decodeURIComponent(match[1]);
      } catch {
        return Response.json({ error: 'Invalid room code.' }, { status: 400 });
      }
    }
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      return Response.json({ error: 'Invalid room code.' }, { status: 400 });
    }

    const now = Date.now();
    const rawQueryMode = url.searchParams.get('mode');
    const queryMode: CoopRoomMode | undefined = isCoopRoomMode(rawQueryMode) ? rawQueryMode : undefined;
    let roomRow = this.ensureRoomRow(code, now, queryMode ?? 'summit');
    if (queryMode && roomRow.phase === 'lobby' && this.getPlayerRows().length === 0 && roomRow.mode !== queryMode) {
      this.ctx.storage.sql.exec(`UPDATE room_state SET mode = ?, updated_at = ? WHERE id = 1`, queryMode, now);
      roomRow = this.getRoomRow()!;
    }
    const roomMode = this.getRoomMode(roomRow);

    const rawPlayerId = url.searchParams.get('playerId')?.trim() || `p_${generateToken().slice(0, 8)}`;
    const requestedPlayerId = rawPlayerId.slice(0, 64);
    const rawName = url.searchParams.get('name')?.trim() || 'Climber';
    const name = rawName.slice(0, 32);
    const rawFighter = url.searchParams.get('fighter');
    const parsedQueryFighter = parseWireFighterName(rawFighter);
    const requestedFighter: CoopFighterName = parsedQueryFighter ?? 'Orange Tabby';
    const providedToken = url.searchParams.get('sessionToken')?.trim() || null;

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    // In Adventure mode, reclaim disconnected slots past grace (and promote host if needed)
    // before checking capacity so new drop-in teammates can take vacated slots cleanly.
    if (roomMode === 'adventure') {
      this.reapExpiredAdventurePlayers(now);
      roomRow = this.getRoomRow() ?? roomRow;
    }

    const players = this.getPlayerRows();
    // Match returning player by player_id first, then by session_token.
    // In Summit mode during an active climb, also match unique disconnected name/fighter/slot
    // (prevents wipe/duplicate slot on rejoin). In Adventure mode, drop-in teammates are distinct!
    let existingPlayer = players.find(p => p.player_id === requestedPlayerId);
    if (!existingPlayer && providedToken) {
      existingPlayer = players.find(p => p.session_token === providedToken);
    }
    if (!existingPlayer && roomMode === 'summit' && roomRow.phase !== 'lobby') {
      const normalizedName = name.trim().toLowerCase();
      if (normalizedName && normalizedName !== 'climber') {
        const nameMatches = players.filter(
          p => p.connected === 0 && p.name.trim().toLowerCase() === normalizedName,
        );
        if (nameMatches.length === 1) {
          existingPlayer = nameMatches[0];
        }
      }
      if (!existingPlayer && url.searchParams.has('fighter') && parsedQueryFighter) {
        const fighterMatches = players.filter(
          p => p.connected === 0 && p.fighter === parsedQueryFighter,
        );
        if (fighterMatches.length === 1) {
          existingPlayer = fighterMatches[0];
        }
      }
      if (!existingPlayer) {
        const disconnectedSlots = players.filter(p => p.connected === 0);
        if (disconnectedSlots.length === 1 && players.length >= 2) {
          existingPlayer = disconnectedSlots[0];
        }
      }
    }
    const playerId = existingPlayer ? existingPlayer.player_id : requestedPlayerId;

    // In Summit mode, forbid inserting brand-new player rows after the climb has left the lobby
    // (prevents duplicate slots & inflated Boss HP when multiple climbers rejoin from fresh tabs).
    // In Adventure mode, players may drop in during ANY phase (spectating if joining mid-fight).
    if (!existingPlayer && roomMode === 'summit' && roomRow.phase !== 'lobby') {
      this.ctx.acceptWebSocket(server, ['rejected']);
      this.sendToSocket(server, {
        type: 'ERROR',
        code: 'INVALID_PHASE',
        message: 'This Starfall Summit Co-Op climb is already in progress. Rejoin from your original climber session.',
      });
      try {
        server.close(4003, 'CLIMB_IN_PROGRESS');
      } catch {
        /* ignore close errors */
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    // In Summit mode, only evict expired disconnected slots while still in the lobby — NEVER evict
    // a mid-climb climber (their character, HP, weapons, evolutions, gold, and perks must stay intact!).
    let activePlayers = players;
    if (!existingPlayer && roomMode === 'summit' && roomRow.phase === 'lobby' && players.length >= COOP_MAX_PLAYERS) {
      const expired = players.find(
        p => p.connected === 0 && now - p.last_seen_at > COOP_RECONNECT_GRACE_MS,
      );
      if (expired) {
        this.ctx.storage.sql.exec(`DELETE FROM players WHERE player_id = ?`, expired.player_id);
        activePlayers = this.getPlayerRows();
        if (expired.role === 'host' && activePlayers.length > 0) {
          // Promote the existing lowest joined_order player rather than the newly joining player.
          this.ctx.storage.sql.exec(
            `UPDATE players SET role = 'host' WHERE player_id = ?`,
            activePlayers[0].player_id,
          );
          activePlayers = this.getPlayerRows();
        }
      }
    }

    if (!existingPlayer && activePlayers.length >= COOP_MAX_PLAYERS) {
      this.ctx.acceptWebSocket(server, ['rejected']);
      this.sendToSocket(server, {
        type: 'ERROR',
        code: 'ROOM_FULL',
        message:
          roomMode === 'adventure'
            ? `This Adventure Co-Op room is already full (max ${COOP_MAX_PLAYERS} players).`
            : `This Starfall Summit Co-Op room is already full (max ${COOP_MAX_PLAYERS} players).`,
      });
      try {
        server.close(4001, 'ROOM_FULL');
      } catch {
        /* ignore close errors */
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    // Close any previous open WebSocket for the same playerId (e.g. fast reload reconnect)
    for (const stale of this.ctx.getWebSockets(playerId)) {
      try {
        stale.close(4000, 'replaced_by_reconnect');
      } catch {
        /* ignore */
      }
    }

    let sessionToken: string;
    let presenceEvent: 'joined' | 'reconnected';

    if (existingPlayer) {
      sessionToken = existingPlayer.session_token;
      const inLobby = roomRow.phase === 'lobby';
      const canSwapIdentity =
        inLobby ||
        (roomMode === 'adventure' &&
          (roomRow.phase !== 'fight' || existingPlayer.spectating_fight === 1));
      // Refresh name if explicitly provided (non-default mid-climb); NEVER overwrite fighter during an active Summit climb or active fight!
      const nextName =
        url.searchParams.has('name') && name && (canSwapIdentity || name !== 'Climber')
          ? name
          : existingPlayer.name;
      const nextFighter =
        canSwapIdentity && url.searchParams.has('fighter') && parsedQueryFighter
          ? parsedQueryFighter
          : (existingPlayer.fighter as CoopFighterName);

      this.ctx.storage.sql.exec(
        `UPDATE players
         SET name = ?, fighter = ?, connected = 1, last_seen_at = ?
         WHERE player_id = ?`,
        nextName,
        nextFighter,
        now,
        playerId,
      );
      presenceEvent = 'reconnected';
    } else {
      const hasHost = activePlayers.some(p => p.role === 'host');
      const role: CoopRole = hasHost ? 'guest' : 'host';
      const joinedOrder = activePlayers.reduce((max, p) => Math.max(max, p.joined_order), 0) + 1;
      sessionToken = providedToken || generateToken();

      // In Adventure mode, players joining during an active fight spectate until the fight finishes
      // so the active fight's locked N× boss HP and termination checks stay fair and consistent.
      let spectatingFight = 0;
      if (roomMode === 'adventure' && roomRow.phase === 'fight') {
        const liveFight = safeJsonParse<CoopFightSnapshot | null>(roomRow.fight_json, null);
        if (liveFight && liveFight.outcome === 'active') {
          spectatingFight = 1;
        }
      }

      // Default each joining guest to an unused distinct fighter if none explicitly requested
      let initialFighter: CoopFighterName = requestedFighter;
      if (!url.searchParams.has('fighter') && role === 'guest') {
        const taken = new Set(activePlayers.map(p => p.fighter));
        const defaultRotation: readonly CoopFighterName[] = [
          'Orange Tabby',
          'Sly Fox',
          'Emperor Penguin',
          'Panda',
          'Corgi',
          'Axolotl',
          'Cairn Turtle',
          'Ember Tiger',
        ];
        initialFighter = defaultRotation.find(f => !taken.has(f)) ?? 'Sly Fox';
      }

      this.ctx.storage.sql.exec(
        `INSERT INTO players (
          player_id, role, name, fighter, session_token, ready, connected, last_seen_at,
          hearts, max_hearts, combo, caged, rescue_progress, rescue_needed,
          voted_node_id, phase_ready, spectating_fight, joined_order, build_json
        ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 0, 0, 0, ?, NULL, 0, ?, ?, NULL)`,
        playerId,
        role,
        name,
        initialFighter,
        sessionToken,
        now,
        COOP_DEFAULT_MAX_HEARTS,
        COOP_DEFAULT_MAX_HEARTS,
        COOP_CAGE_RESCUE_SETS,
        spectatingFight,
        joinedOrder,
      );
      presenceEvent = 'joined';
    }

    this.ctx.acceptWebSocket(server, [playerId]);
    const attachment: SocketAttachment = {
      playerId,
      sessionToken,
      code: roomRow.code,
    };
    server.serializeAttachment(attachment);

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const playerInfo = snapshot.players.find(p => p.playerId === playerId)!;

    await this.scheduleIdleCleanup(now);

    this.sendToSocket(server, {
      type: 'SNAPSHOT',
      snapshot,
      yourPlayerId: playerId,
      sessionToken,
    });

    this.broadcast({
      type: 'PLAYER_PRESENCE',
      player: playerInfo,
      event: presenceEvent,
      players: snapshot.players,
      seq,
    });

    return new Response(null, { status: 101, webSocket: client });
  }

  // -------------------------------------------------------------------------
  // WebSocket Hibernation Handlers
  // -------------------------------------------------------------------------

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const rawText =
      typeof message === 'string' ? message : new TextDecoder().decode(message);

    if (rawText === 'ping') {
      try {
        ws.send('pong');
      } catch {
        /* ignore */
      }
      return;
    }

    const identity = this.getSocketIdentity(ws);
    if (!identity) {
      this.sendError(ws, 'INVALID_MESSAGE', 'Unrecognized WebSocket session.');
      return;
    }

    const parsed = parseClientMessage(rawText);
    if (!parsed) {
      this.sendError(ws, 'INVALID_MESSAGE', 'Malformed or unsupported message payload.');
      return;
    }

    const now = Date.now();
    this.ctx.storage.sql.exec(
      `UPDATE players SET last_seen_at = ?, connected = 1 WHERE player_id = ?`,
      now,
      identity.playerId,
    );
    await this.scheduleIdleCleanup(now);

    try {
      this.handleMessage(ws, identity, parsed, now);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected co-op room error.';
      this.sendError(ws, 'INTERNAL_ERROR', msg);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    await this.handleSocketGone(ws, code, reason);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleSocketGone(ws);
  }

  private async handleSocketGone(ws: WebSocket, code?: number, reason?: string): Promise<void> {
    const identity = this.getSocketIdentity(ws);
    if (!identity) return;

    // Only mark disconnected if no newer active socket exists for this playerId
    const remaining = this.ctx
      .getWebSockets(identity.playerId)
      .filter(candidate => candidate !== ws);
    if (remaining.length > 0) return;

    const now = Date.now();
    const existing = this.getPlayerRow(identity.playerId);
    if (!existing) return;

    const room = this.getRoomRow();
    if (!room) return;
    const roomMode = this.getRoomMode(room);

    if ((room.phase === 'lobby' || roomMode === 'adventure') && code === 1000 && reason === 'client_disconnect') {
      this.removeLobbyPlayer(ws, room, existing, now);
      await this.scheduleIdleCleanup(now);
      return;
    }

    this.ctx.storage.sql.exec(
      `UPDATE players SET connected = 0, last_seen_at = ? WHERE player_id = ?`,
      now,
      identity.playerId,
    );

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updatedPlayer = snapshot.players.find(p => p.playerId === identity.playerId);

    if (updatedPlayer) {
      this.broadcast(
        {
          type: 'PLAYER_PRESENCE',
          player: updatedPlayer,
          event: 'disconnected',
          players: snapshot.players,
          seq,
        },
        ws,
      );
    }

    // If the last active uncaged/non-exhausted fighter disconnects mid-fight while all remaining
    // connected participating teammates are already caged or out of moves, end the fight cleanly.
    if (room.phase === 'fight') {
      this.checkActiveFightDefeatAfterRosterChange(room, now);
    }

    await this.scheduleIdleCleanup(now);
  }

  // -------------------------------------------------------------------------
  // Alarm — 30-Minute Inactivity Cleanup
  // -------------------------------------------------------------------------

  async alarm(): Promise<void> {
    const now = Date.now();
    const room = this.getRoomRow();
    if (room) {
      if (this.getRoomMode(room) === 'adventure') {
        this.reapExpiredAdventurePlayers(now);
      }
      const freshRoom = this.getRoomRow();
      if (freshRoom && freshRoom.phase === 'fight') {
        this.checkActiveFightDefeatAfterRosterChange(freshRoom, now, {
          respectReconnectGrace: true,
        });
      }
    }

    const activeSockets = this.ctx
      .getWebSockets()
      .filter(ws => !this.ctx.getTags(ws).includes('rejected'));

    if (activeSockets.length > 0) {
      // Room still has active sockets; defer cleanup (preserving any active-fight grace alarm).
      await this.scheduleIdleCleanup(now);
      return;
    }

    // No connected clients and inactivity alarm fired: clean up room storage.
    this.ctx.storage.sql.exec(`DELETE FROM players;`);
    this.ctx.storage.sql.exec(`DELETE FROM room_state;`);
    await this.ctx.storage.deleteAlarm();
  }

  // -------------------------------------------------------------------------
  // Message Dispatch
  // -------------------------------------------------------------------------

  private handleMessage(
    ws: WebSocket,
    identity: SocketAttachment,
    msg: CoopClientMessage,
    now: number,
  ): void {
    const room = this.getRoomRow();
    const sender = this.getPlayerRow(identity.playerId);
    if (!room || !sender) {
      this.sendError(ws, 'ROOM_NOT_FOUND', 'Room state has expired.');
      return;
    }

    switch (msg.type) {
      case 'JOIN':
        this.onJoin(ws, room, sender, msg, now);
        return;
      case 'UPDATE_LOBBY':
        this.onUpdateLobby(ws, room, sender, msg, now);
        return;
      case 'START_CLIMB':
        this.onStartClimb(ws, room, sender, msg, now);
        return;
      case 'VOTE_NODE':
        this.onVoteNode(ws, room, sender, msg, now);
        return;
      case 'PHASE_READY':
        this.onPhaseReady(ws, room, sender, msg, now);
        return;
      case 'CANCEL_PREVIEW':
        this.onCancelPreview(ws, room, now);
        return;
      case 'START_FIGHT':
        this.onStartFight(ws, room, sender, msg, now);
        return;
      case 'DEAL_DAMAGE':
        this.onDealDamage(ws, room, sender, msg, now);
        return;
      case 'PARRY_REPORT':
        this.onParryReport(ws, room, sender, msg, now);
        return;
      case 'BOARD_COUNTER_STATUS':
        this.onBoardCounterStatus(ws, room, sender, msg, now);
        return;
      case 'SYNERGY_DELTA':
        this.onSynergyDelta(ws, room, sender, msg, now);
        return;
      case 'PLAYER_HEART_UPDATE':
        this.onPlayerHeartUpdate(room, sender, msg, now);
        return;
      case 'FIGHT_TIMEOUT':
        this.onFightTimeout(ws, room, now);
        return;
      case 'TIME_DELTA':
        this.onTimeDelta(ws, room, sender, msg, now);
        return;
      case 'SYNC_PLAYER_STATE':
        this.onSyncPlayerState(room, sender, msg, now);
        return;
      case 'SUBMIT_FIGHT_BREAKDOWN':
        this.onSubmitFightBreakdown(room, sender, msg, now);
        return;
      case 'SEND_GIFT':
        this.onSendGift(sender, msg, now);
        return;
      case 'EMOTE':
        this.onEmote(sender, msg, now);
        return;
      case 'SET_PHASE':
        this.onSetPhase(ws, room, sender, msg, now);
        return;
      case 'REQUEST_SNAPSHOT': {
        if (this.getRoomMode(room) === 'adventure') {
          this.reapExpiredAdventurePlayers(now);
        }
        const refreshedRoom = this.getRoomRow();
        if (refreshedRoom && refreshedRoom.phase === 'fight') {
          this.checkActiveFightDefeatAfterRosterChange(refreshedRoom, now, {
            respectReconnectGrace: true,
          });
        }
        this.sendSnapshotTo(ws, this.getPlayerRow(sender.player_id) ?? sender);
        return;
      }
      case 'SELECT_ADVENTURE_LEVEL':
        this.onSelectAdventureLevel(ws, room, sender, msg, now);
        return;
      case 'PLAYER_MOVES_EXHAUSTED':
        this.onPlayerMovesExhausted(ws, room, sender, msg, now);
        return;
      case 'RETURN_TO_ADVENTURE_MAP':
        this.onReturnToAdventureMap(ws, room, sender, now);
        return;
      case 'LEAVE_LOBBY':
        this.onLeaveLobby(ws, room, sender, now);
        return;
    }
  }

  private removeLobbyPlayer(
    ws: WebSocket,
    room: RoomStateRow,
    player: PlayerRow,
    now: number,
  ): void {
    const departedInfo: CoopPlayerInfo = {
      ...this.rowToPlayerInfo(player),
      connected: false,
    };

    this.ctx.storage.sql.exec(`DELETE FROM players WHERE player_id = ?`, player.player_id);

    let promotedHostId: string | null = null;
    if (player.role === 'host') {
      const remaining = this.getPlayerRows();
      if (remaining.length > 0) {
        // Promote the earliest-joined connected player (falling back to earliest joined if none connected).
        const nextHost = remaining.find(p => p.connected === 1) ?? remaining[0];
        this.ctx.storage.sql.exec(
          `UPDATE players SET role = 'host' WHERE player_id = ?`,
          nextHost.player_id,
        );
        promotedHostId = nextHost.player_id;
      }
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast(
      {
        type: 'PLAYER_PRESENCE',
        player: departedInfo,
        event: 'disconnected',
        players: snapshot.players,
        seq,
      },
      ws,
    );
    if (promotedHostId) {
      const promotedInfo = snapshot.players.find(p => p.playerId === promotedHostId);
      if (promotedInfo) {
        this.broadcast(
          {
            type: 'PLAYER_PRESENCE',
            player: promotedInfo,
            event: 'updated',
            players: snapshot.players,
            seq,
          },
          ws,
        );
      }
    }
    this.broadcastSnapshots(snapshot);

    if (room.phase === 'fight' && this.getRoomMode(room) === 'adventure') {
      const refreshedRoom = this.getRoomRow();
      if (refreshedRoom) {
        this.checkActiveFightDefeatAfterRosterChange(refreshedRoom, now);
      }
    }
  }

  private onLeaveLobby(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    now: number,
  ): void {
    if (this.getRoomMode(room) === 'summit' && room.phase !== 'lobby') return;
    this.removeLobbyPlayer(ws, room, sender, now);
  }

  private onJoin(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'JOIN' }>,
    now: number,
  ): void {
    if (
      msg.mode &&
      room.phase === 'lobby' &&
      sender.role === 'host' &&
      this.getPlayerRows().length <= 1 &&
      room.mode !== msg.mode
    ) {
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET mode = ?, updated_at = ? WHERE id = 1`,
        msg.mode,
        now,
      );
      room = this.getRoomRow() ?? room;
    }

    const roomMode = this.getRoomMode(room);
    const inLobby = room.phase === 'lobby';
    const canSwapIdentity =
      inLobby || (roomMode === 'adventure' && (room.phase !== 'fight' || sender.spectating_fight === 1));
    const nextName =
      msg.name && (canSwapIdentity || msg.name !== 'Climber') ? msg.name : sender.name;
    // Never overwrite a climber's chosen fighter mid-climb on reconnect/rejoin (Adventure allows swapping outside active fights)!
    const nextFighter = canSwapIdentity
      ? (msg.fighter ?? (sender.fighter as CoopFighterName))
      : (sender.fighter as CoopFighterName);
    const nextWardrobeJson = msg.wardrobe ? JSON.stringify(msg.wardrobe) : sender.wardrobe_json;
    this.ctx.storage.sql.exec(
      `UPDATE players SET name = ?, fighter = ?, connected = 1, last_seen_at = ?, wardrobe_json = ? WHERE player_id = ?`,
      nextName,
      nextFighter,
      now,
      nextWardrobeJson,
      sender.player_id,
    );
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updated = snapshot.players.find(p => p.playerId === sender.player_id)!;

    this.sendToSocket(ws, {
      type: 'SNAPSHOT',
      snapshot,
      yourPlayerId: sender.player_id,
      sessionToken: sender.session_token,
    });
    this.broadcast({
      type: 'PLAYER_PRESENCE',
      player: updated,
      event: 'updated',
      players: snapshot.players,
      seq,
    });

    if (room.phase === 'fight') {
      const refreshedRoom = this.getRoomRow();
      if (refreshedRoom) {
        this.checkActiveFightDefeatAfterRosterChange(refreshedRoom, now, {
          respectReconnectGrace: true,
        });
      }
    }
  }

  private onUpdateLobby(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>,
    now: number,
  ): void {
    const roomMode = this.getRoomMode(room);
    if (roomMode === 'summit' && room.phase !== 'lobby') {
      this.sendError(ws, 'INVALID_PHASE', 'Lobby settings can only be edited in the lobby.');
      return;
    }
    if (roomMode === 'adventure' && room.phase === 'fight' && sender.spectating_fight === 0) {
      this.sendError(ws, 'INVALID_PHASE', 'Cannot edit lobby settings during an active fight.');
      return;
    }

    const nextFighter = msg.fighter ?? (sender.fighter as CoopFighterName);
    const nextName = msg.name ?? sender.name;
    const nextReady = typeof msg.ready === 'boolean' ? (msg.ready ? 1 : 0) : sender.ready;
    const nextWardrobeJson = msg.wardrobe ? JSON.stringify(msg.wardrobe) : sender.wardrobe_json;

    this.ctx.storage.sql.exec(
      `UPDATE players SET fighter = ?, name = ?, ready = ?, last_seen_at = ?, wardrobe_json = ? WHERE player_id = ?`,
      nextFighter,
      nextName,
      nextReady,
      now,
      nextWardrobeJson,
      sender.player_id,
    );

    if (sender.role === 'host') {
      const nextAscension = typeof msg.ascension === 'number' ? msg.ascension : room.ascension;
      const nextSeed = typeof msg.seed === 'number' ? msg.seed : room.seed;
      const nextThemePacks = Array.isArray(msg.themePacks)
        ? JSON.stringify(msg.themePacks)
        : room.theme_packs;

      this.ctx.storage.sql.exec(
        `UPDATE room_state SET ascension = ?, seed = ?, theme_packs = ?, updated_at = ? WHERE id = 1`,
        nextAscension,
        nextSeed,
        nextThemePacks,
        now,
      );
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updatedPlayer = snapshot.players.find(p => p.playerId === sender.player_id)!;

    this.broadcast({
      type: 'PLAYER_PRESENCE',
      player: updatedPlayer,
      event: 'updated',
      players: snapshot.players,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onStartClimb(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'START_CLIMB' }>,
    now: number,
  ): void {
    if (room.phase !== 'lobby') {
      this.sendError(ws, 'INVALID_PHASE', 'Climb has already started.');
      return;
    }
    if (sender.role !== 'host') {
      this.sendError(ws, 'NOT_HOST', 'Only the host can start the co-op climb.');
      return;
    }

    const players = this.getPlayerRows();
    if (players.length === 0 || players.some(p => p.ready !== 1)) {
      this.sendError(ws, 'NOT_READY', 'All climbers must ready up before starting the climb.');
      return;
    }

    const nextSeed = typeof msg.seed === 'number' ? msg.seed : room.seed;
    const nextAscension = typeof msg.ascension === 'number' ? msg.ascension : room.ascension;
    const nextThemePacks = Array.isArray(msg.themePacks)
      ? JSON.stringify(msg.themePacks)
      : room.theme_packs;

    this.ctx.storage.sql.exec(
      `UPDATE room_state
       SET phase = 'map', seed = ?, ascension = ?, theme_packs = ?,
           act = 1, floor = 1, current_node_id = NULL, fight_json = NULL,
           node_challenges_json = '{}', updated_at = ?
       WHERE id = 1`,
      nextSeed,
      nextAscension,
      nextThemePacks,
      now,
    );
    this.ctx.storage.sql.exec(
      `UPDATE players
       SET voted_node_id = NULL, phase_ready = 0, spectating_fight = 0, caged = 0, rescue_progress = 0,
           combo = 0, hearts = max_hearts, build_json = NULL`,
    );

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();

    this.broadcast({
      type: 'PHASE_ADVANCED',
      fromPhase: 'lobby',
      toPhase: 'map',
      act: snapshot.act,
      floor: snapshot.floor,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onVoteNode(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'VOTE_NODE' }>,
    now: number,
  ): void {
    if (room.phase !== 'map') {
      this.sendError(ws, 'INVALID_PHASE', 'Map voting is only allowed on the map phase.');
      return;
    }
    if (msg.nextPhase !== undefined && !ALLOWED_MAP_NODE_NEXT_PHASES.has(msg.nextPhase)) {
      this.sendError(
        ws,
        'INVALID_PHASE',
        `Map voting cannot transition directly to phase '${msg.nextPhase}'.`,
      );
      return;
    }

    this.ctx.storage.sql.exec(
      `UPDATE players SET voted_node_id = ?, last_seen_at = ? WHERE player_id = ?`,
      msg.nodeId,
      now,
      sender.player_id,
    );

    const players = this.getPlayerRows();
    const connectedPlayers = players.filter(p => p.connected === 1);
    const unanimous =
      msg.nodeId !== null &&
      players.length > 0 &&
      players.every(p => p.voted_node_id === msg.nodeId);
    const leaderConfirmed = Boolean(
      msg.confirm &&
        msg.nodeId !== null &&
        (sender.role === 'host' ||
          (players.some(p => p.connected === 0) &&
            this.isEffectiveLeader(sender, players) &&
            connectedPlayers.length > 0 &&
            connectedPlayers.every(p => p.voted_node_id === msg.nodeId))),
    );

    if (unanimous || leaderConfirmed) {
      const selectedNodeId = msg.nodeId!;
      const nextPhase: CoopPhase = msg.nextPhase ?? mapNodeKindToPhase(msg.nodeKind);

      this.ctx.storage.sql.exec(
        `UPDATE room_state SET current_node_id = ?, phase = ?, fight_json = NULL, updated_at = ? WHERE id = 1`,
        selectedNodeId,
        nextPhase,
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET voted_node_id = NULL, phase_ready = 0`);

      const seq = this.bumpRoomSeq(now);
      const snapshot = this.loadSnapshotOrThrow();

      this.broadcast({
        type: 'NODE_SELECTED',
        nodeId: selectedNodeId,
        nextPhase,
        seq,
      });
      this.broadcastSnapshots(snapshot);
      return;
    }

    const seq = this.bumpRoomSeq(now);
    const mapVotes = this.buildMapVotes(players);
    this.broadcast({
      type: 'VOTE_UPDATED',
      mapVotes,
      seq,
    });
  }

  private onPhaseReady(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'PHASE_READY' }>,
    now: number,
  ): void {
    let currentPhase = room.phase as CoopPhase;

    // Self-heal fight->reward race: if fight already ended in victory / final wave 0 HP, advance to 'reward'
    // before applying the player's PHASE_READY so Ready never stalls on an outdated 'fight' phase.
    if (currentPhase === 'fight') {
      const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
      if (
        fight &&
        (fight.outcome === 'victory' ||
          (fight.bossHp <= 0 && fight.waveIndex + 1 >= fight.totalWaves))
      ) {
        fight.bossHp = 0;
        fight.outcome = 'victory';
        fight.endedAt = fight.endedAt ?? now;
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET phase = 'reward', fight_json = ?, updated_at = ? WHERE id = 1`,
          JSON.stringify(fight),
          now,
        );
        for (const p of this.getPlayerRows()) {
          if (p.caged === 1 || p.hearts <= 0) {
            const revivedHearts = Math.max(
              1,
              Math.min(Math.max(p.hearts, COOP_REVIVE_HEARTS), p.max_hearts),
            );
            this.ctx.storage.sql.exec(
              `UPDATE players SET caged = 0, rescue_progress = 0, hearts = ? WHERE player_id = ?`,
              revivedHearts,
              p.player_id,
            );
          }
        }
        this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
        currentPhase = 'reward';
      }
    }

    if (!BARRIER_PHASES.has(currentPhase)) {
      // If the party already moved ahead (e.g. map/victory/defeat), send a fresh authoritative
      // SNAPSHOT so a lagging client reconciles immediately instead of getting stuck!
      if (currentPhase === 'map' || currentPhase === 'victory' || currentPhase === 'defeat') {
        this.sendSnapshotTo(ws, sender);
        return;
      }
      this.sendError(ws, 'INVALID_PHASE', `Phase '${currentPhase}' does not use a ready barrier.`);
      return;
    }

    const allowedNext = ALLOWED_BARRIER_NEXT_PHASES[currentPhase] ?? [];
    if (msg.nextPhase !== undefined && !allowedNext.includes(msg.nextPhase)) {
      // Reject illegal/stale transitions (e.g. 'reward' -> 'fight' from a lagging 'preview' client)
      // and reply with an authoritative reconciling SNAPSHOT instead of corrupting room state.
      this.sendSnapshotTo(ws, sender);
      return;
    }

    this.ctx.storage.sql.exec(
      `UPDATE players SET phase_ready = ?, last_seen_at = ? WHERE player_id = ?`,
      msg.ready ? 1 : 0,
      now,
      sender.player_id,
    );

    const players = this.getPlayerRows();
    const allReady = players.length > 0 && players.every(p => p.phase_ready === 1);
    const connectedPlayers = players.filter(p => p.connected === 1);
    const leaderForced = Boolean(
      msg.force &&
        players.some(p => p.connected === 0) &&
        this.isEffectiveLeader(sender, players) &&
        connectedPlayers.length > 0 &&
        connectedPlayers.every(p => p.phase_ready === 1),
    );

    if (allReady || leaderForced) {
      let toPhase: CoopPhase = msg.nextPhase ?? defaultNextPhaseAfterBarrier(currentPhase);
      if (!allowedNext.includes(toPhase)) {
        this.sendSnapshotTo(ws, sender);
        return;
      }
      let nextAct = typeof msg.act === 'number' ? msg.act : room.act;
      const nextFloor = typeof msg.floor === 'number' ? msg.floor : room.floor;

      // Never strand a Summit party on a dead-end Act Boss node on 'map' without advancing Act or winning:
      // Act 1 Final Boss reward promotes to 'victory'; Endless Act 2+ Boss advances into the next Act.
      if (
        this.getRoomMode(room) === 'summit' &&
        currentPhase === 'reward' &&
        toPhase === 'map' &&
        nextAct <= room.act &&
        isSummitBossNodeId(room.current_node_id)
      ) {
        if (room.act === 1) {
          toPhase = 'victory';
        } else {
          nextAct = room.act + 1;
        }
      }

      const nextNodeId = nextAct > room.act ? null : room.current_node_id;
      const nextFightJson =
        toPhase === 'victory' || toPhase === 'defeat' ? room.fight_json : null;

      this.ctx.storage.sql.exec(
        `UPDATE room_state SET phase = ?, act = ?, floor = ?, current_node_id = ?, fight_json = ?, updated_at = ? WHERE id = 1`,
        toPhase,
        nextAct,
        nextFloor,
        nextNodeId,
        nextFightJson,
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, spectating_fight = 0`);

      const seq = this.bumpRoomSeq(now);
      const snapshot = this.loadSnapshotOrThrow();

      this.broadcast({
        type: 'PHASE_ADVANCED',
        fromPhase: currentPhase,
        toPhase,
        act: snapshot.act,
        floor: snapshot.floor,
        seq,
      });
      this.broadcastSnapshots(snapshot);
      return;
    }

    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'PHASE_READY_UPDATED',
      phase: currentPhase,
      phaseReady: this.buildPhaseReady(players),
      seq,
    });
  }

  private onCancelPreview(ws: WebSocket, room: RoomStateRow, _now: number): void {
    // Before Battle is strictly locked once the party agrees to enter so bonus challenges
    // cannot be farmed/rerolled by backing out to the map.
    this.sendError(
      ws,
      'INVALID_PHASE',
      room.phase === 'preview'
        ? 'Before Battle is locked once the party enters.'
        : 'Cannot cancel preview outside preview phase.',
    );
    const identity = this.getSocketIdentity(ws);
    const player = identity ? this.getPlayerRow(identity.playerId) : null;
    if (player) {
      this.sendSnapshotTo(ws, player);
    }
  }

  private onSelectAdventureLevel(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SELECT_ADVENTURE_LEVEL' }>,
    now: number,
  ): void {
    if (this.getRoomMode(room) !== 'adventure') {
      this.sendError(ws, 'INVALID_PHASE', 'SELECT_ADVENTURE_LEVEL is only supported in adventure mode.');
      return;
    }

    this.reapExpiredAdventurePlayers(now);
    const refreshedRoom = this.getRoomRow() ?? room;
    const players = this.getPlayerRows();
    const currentSender = this.getPlayerRow(sender.player_id) ?? sender;

    if (!this.isEffectiveLeader(currentSender, players)) {
      this.sendError(ws, 'NOT_HOST', 'Only the host can select an Adventure level.');
      return;
    }

    const activeFight = safeJsonParse<CoopFightSnapshot | null>(refreshedRoom.fight_json, null);
    if (refreshedRoom.phase === 'fight' && activeFight && activeFight.outcome === 'active') {
      this.sendError(ws, 'INVALID_PHASE', 'Cannot select a new Adventure level while a fight is active.');
      return;
    }

    const nextPhase: CoopPhase = msg.openPreview === false ? 'map' : 'preview';
    this.ctx.storage.sql.exec(
      `UPDATE room_state
       SET adventure_level_id = ?, current_node_id = ?, phase = ?, fight_json = NULL, updated_at = ?
       WHERE id = 1`,
      msg.levelId,
      msg.levelId,
      nextPhase,
      now,
    );
    this.ctx.storage.sql.exec(
      `UPDATE players
       SET phase_ready = 0, voted_node_id = NULL, spectating_fight = 0, caged = 0, rescue_progress = 0,
           hearts = CASE WHEN hearts <= 0 THEN max_hearts ELSE hearts END`,
    );

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({
      type: 'ADVENTURE_LEVEL_SELECTED',
      levelId: msg.levelId,
      phase: nextPhase,
      seq,
    });
    this.broadcast({
      type: 'PHASE_READY_UPDATED',
      phase: nextPhase,
      phaseReady: snapshot.phaseReady,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onReturnToAdventureMap(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    now: number,
  ): void {
    if (this.getRoomMode(room) !== 'adventure') {
      this.sendError(ws, 'INVALID_PHASE', 'RETURN_TO_ADVENTURE_MAP is only supported in adventure mode.');
      return;
    }

    this.reapExpiredAdventurePlayers(now);
    const refreshedRoom = this.getRoomRow() ?? room;
    const players = this.getPlayerRows();
    const currentSender = this.getPlayerRow(sender.player_id) ?? sender;

    if (!this.isEffectiveLeader(currentSender, players)) {
      this.sendError(ws, 'NOT_HOST', 'Only the host can return the party to the Adventure map.');
      return;
    }

    const fromPhase = refreshedRoom.phase as CoopPhase;
    this.ctx.storage.sql.exec(
      `UPDATE room_state
       SET phase = 'map', fight_json = NULL, updated_at = ?
       WHERE id = 1`,
      now,
    );
    this.ctx.storage.sql.exec(
      `UPDATE players
       SET spectating_fight = 0, caged = 0, rescue_progress = 0, phase_ready = 0,
           voted_node_id = NULL, combo = 0,
           hearts = CASE WHEN hearts <= 0 THEN max_hearts ELSE hearts END`,
    );

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({
      type: 'PHASE_ADVANCED',
      fromPhase,
      toPhase: 'map',
      act: snapshot.act,
      floor: snapshot.floor,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onPlayerMovesExhausted(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    _msg: Extract<CoopClientMessage, { type: 'PLAYER_MOVES_EXHAUSTED' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') {
      return;
    }
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight for move exhaustion update.');
      return;
    }
    if (
      sender.spectating_fight === 1 ||
      (fight.activeFighterIds && !fight.activeFighterIds.includes(sender.player_id))
    ) {
      return;
    }

    fight.movesExhaustedByPlayer = {
      ...(fight.movesExhaustedByPlayer ?? {}),
      [sender.player_id]: true,
    };

    const roomMode = this.getRoomMode(room);
    const defeatEval = this.evaluateActiveFightDefeat(
      roomMode,
      fight,
      this.getPlayerRows(),
      now,
      true,
    );

    if (defeatEval.defeated) {
      const defeatReason = defeatEval.reason;
      fight.outcome = 'defeat';
      fight.defeatReason = defeatReason;
      fight.endedAt = now;
      fight.timerRemainingMs = this.computeLiveFightTimerMs(fight, now);
      fight.timerUpdatedAt = now;
      fight.serverNow = now;
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET phase = 'defeat', fight_json = ?, updated_at = ? WHERE id = 1`,
        JSON.stringify(fight),
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);

      const seq = this.bumpRoomSeq(now);
      const snapshot = this.loadSnapshotOrThrow();
      this.broadcast({
        type: 'PLAYER_MOVES_EXHAUSTED_SYNC',
        playerId: sender.player_id,
        movesExhaustedByPlayer: fight.movesExhaustedByPlayer,
        seq,
      });
      this.broadcast({
        type: 'FIGHT_ENDED',
        outcome: 'defeat',
        reason: defeatReason,
        fight,
        nextPhase: 'defeat',
        seq,
      });
      this.broadcastSnapshots(snapshot);
      return;
    }

    this.saveFight(fight, now);
    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'PLAYER_MOVES_EXHAUSTED_SYNC',
      playerId: sender.player_id,
      movesExhaustedByPlayer: fight.movesExhaustedByPlayer,
      seq,
    });
    if (defeatEval.nextGraceExpiryAt !== undefined) {
      void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);
    }
  }

  private onStartFight(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'START_FIGHT' }>,
    now: number,
  ): void {
    const roomMode = this.getRoomMode(room);
    if (roomMode === 'adventure') {
      this.reapExpiredAdventurePlayers(now);
      room = this.getRoomRow() ?? room;
    }
    const existingFight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);

    // Idempotent guard: if both clients emit START_FIGHT for the same active fight,
    // keep the already-running authoritative fight intact (never reset Boss HP!).
    if (
      room.phase === 'fight' &&
      existingFight &&
      existingFight.outcome === 'active' &&
      existingFight.nodeId === msg.nodeId
    ) {
      // Preserve Hourglass / higher starting clock if a second climber enters with a longer timer
      if (
        existingFight.timerSec > 0 &&
        typeof msg.timerSec === 'number' &&
        msg.timerSec > existingFight.timerSec
      ) {
        const bonusSec = Math.min(120, msg.timerSec - existingFight.timerSec);
        const currentRemainingMs = this.computeLiveFightTimerMs(existingFight, now);
        existingFight.timerSec = msg.timerSec;
        existingFight.timerRemainingMs = Math.min(
          COOP_MAX_FIGHT_TIMER_MS,
          currentRemainingMs + bonusSec * 1000,
        );
        existingFight.timerUpdatedAt = now;
        existingFight.serverNow = now;
        this.saveFight(existingFight, now);
        const seq = this.bumpRoomSeq(now);
        this.broadcast({
          type: 'TIME_SYNC',
          timerRemainingMs: existingFight.timerRemainingMs,
          timerSec: existingFight.timerSec,
          serverNow: now,
          deltaSec: bonusSec,
          seq,
        });
      }
      const identity = this.getSocketIdentity(ws);
      const player = identity ? this.getPlayerRow(identity.playerId) : null;
      if (player) this.sendSnapshotTo(ws, player);
      return;
    }

    if (roomMode === 'summit') {
      // Zombie-fight guard: never let a delayed START_FIGHT from a partner restart
      // an already-finished fight for the same node after KO / defeat / victory.
      if (
        (existingFight && existingFight.nodeId === msg.nodeId && existingFight.outcome !== 'active') ||
        ((room.phase === 'reward' || room.phase === 'defeat' || room.phase === 'victory') &&
          room.current_node_id === msg.nodeId)
      ) {
        const identity = this.getSocketIdentity(ws);
        const player = identity ? this.getPlayerRow(identity.playerId) : null;
        if (player) this.sendSnapshotTo(ws, player);
        return;
      }

      // Strict phase & node authorization guard: fights can only start from 'preview' or 'fight'
      // and must match the room's active nodeId whenever one is selected.
      if (
        (room.phase !== 'preview' && room.phase !== 'fight') ||
        (room.current_node_id !== null && msg.nodeId !== room.current_node_id)
      ) {
        this.sendError(
          ws,
          'INVALID_PHASE',
          room.phase !== 'preview' && room.phase !== 'fight'
            ? `Cannot start a fight during phase '${room.phase}'.`
            : `Fight node '${msg.nodeId}' does not match current room node '${room.current_node_id}'.`,
        );
        return;
      }
    } else {
      // Adventure mode: allow launching from 'preview', 'map', 'reward', 'defeat', 'victory', or 'fight'
      // so Retry and Next Level work seamlessly, while still guarding against delayed duplicate START_FIGHTs.
      const players = this.getPlayerRows();
      const currentSender = this.getPlayerRow(sender.player_id) ?? sender;
      const isLeader = this.isEffectiveLeader(currentSender, players);
      if (
        msg.fightId &&
        existingFight &&
        existingFight.fightId === msg.fightId &&
        existingFight.outcome !== 'active'
      ) {
        this.sendSnapshotTo(ws, currentSender);
        return;
      }
      if (
        (room.phase === 'reward' || room.phase === 'defeat' || room.phase === 'victory') &&
        !isLeader
      ) {
        this.sendSnapshotTo(ws, currentSender);
        return;
      }
      const allowedAdventurePhases: ReadonlySet<string> = new Set([
        'preview',
        'map',
        'reward',
        'defeat',
        'victory',
        'fight',
      ]);
      if (!allowedAdventurePhases.has(room.phase)) {
        this.sendError(
          ws,
          'INVALID_PHASE',
          `Cannot start an Adventure fight during phase '${room.phase}'.`,
        );
        return;
      }
    }

    const cooldownMs = msg.parryCooldownMs ?? 8000;
    const totalWaves = Math.max(msg.totalWaves ?? 1, msg.waveMaxHps?.length ?? 1);
    const initialBossMaxHp =
      msg.waveMaxHps && msg.waveMaxHps.length > 0 ? msg.waveMaxHps[0] : msg.bossMaxHp;
    const initialFoeName =
      msg.waveFoeNames && msg.waveFoeNames.length > 0 ? msg.waveFoeNames[0] : msg.foeName;
    const timerSec =
      typeof msg.timerSec === 'number'
        ? msg.timerSec
        : msg.moveLimit !== undefined
          ? 0
          : 150;
    const levelId =
      msg.levelId ??
      (roomMode === 'adventure' ? (room.adventure_level_id ?? msg.nodeId) : undefined);

    const allPlayers = this.getPlayerRows();
    const connectedPlayers = allPlayers.filter(p => p.connected === 1);
    const activeFighterIds =
      roomMode === 'adventure'
        ? (connectedPlayers.length > 0 ? connectedPlayers : allPlayers).map(p => p.player_id)
        : undefined;

    const fight: CoopFightSnapshot = {
      fightId: msg.fightId ?? `fight_${msg.nodeId}_${now}`,
      nodeId: msg.nodeId,
      foeName: initialFoeName,
      bossHp: initialBossMaxHp,
      bossMaxHp: initialBossMaxHp,
      waveIndex: 0,
      totalWaves,
      ...(msg.waveMaxHps ? { waveMaxHps: msg.waveMaxHps } : {}),
      ...(msg.waveFoeNames ? { waveFoeNames: msg.waveFoeNames } : {}),
      ...(msg.moveLimit !== undefined ? { moveLimit: msg.moveLimit } : {}),
      ...(msg.moveLimit !== undefined || roomMode === 'adventure'
        ? { movesExhaustedByPlayer: {} }
        : {}),
      ...(levelId ? { levelId } : {}),
      ...(activeFighterIds ? { activeFighterIds } : {}),
      startedAt: now,
      timerSec,
      timerRemainingMs: timerSec * 1000,
      timerUpdatedAt: now,
      serverNow: now,
      parryPhase: 'calm',
      parryMsLeft: cooldownMs,
      parryDurationMs: cooldownMs,
      parryStallsUsed: 0,
      parryByPlayer: {},
      boardHasCounter: {},
      fairnessStalled: false,
      synergy: createEmptySynergyCounters(),
      damageByPlayer: {},
      damageTimeline: [{ tMs: 0, byPlayer: {} }],
      setsByPlayer: {},
      totalParries: 0,
      breakdownByPlayer: {},
      outcome: 'active',
    };

    if (roomMode === 'adventure') {
      this.ctx.storage.sql.exec(
        `UPDATE room_state
         SET phase = 'fight', current_node_id = ?, adventure_level_id = ?, fight_json = ?, updated_at = ?
         WHERE id = 1`,
        msg.nodeId,
        levelId ?? msg.nodeId,
        JSON.stringify(fight),
        now,
      );
      const activeSet = new Set(activeFighterIds ?? []);
      for (const p of allPlayers) {
        const isParticipating = activeSet.has(p.player_id);
        this.ctx.storage.sql.exec(
          `UPDATE players
           SET phase_ready = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0,
               combo = 0, hearts = max_hearts, spectating_fight = ?
           WHERE player_id = ?`,
          isParticipating ? 0 : 1,
          p.player_id,
        );
      }
    } else {
      this.ctx.storage.sql.exec(
        `UPDATE room_state
         SET phase = 'fight', current_node_id = ?, fight_json = ?, updated_at = ?
         WHERE id = 1`,
        msg.nodeId,
        JSON.stringify(fight),
        now,
      );
      this.ctx.storage.sql.exec(
        `UPDATE players
         SET phase_ready = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0,
             combo = 0, spectating_fight = 0, hearts = CASE WHEN hearts <= 0 THEN 1 ELSE hearts END`,
      );
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();

    this.broadcast({
      type: 'FIGHT_STARTED',
      fight,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onDealDamage(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'DEAL_DAMAGE' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') {
      // Ignore trailing in-flight damage packets from a partner right after KO/defeat.
      return;
    }
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight to apply damage to.');
      return;
    }
    if (
      sender.caged === 1 ||
      sender.spectating_fight === 1 ||
      (fight.activeFighterIds && !fight.activeFighterIds.includes(sender.player_id))
    ) {
      return;
    }

    const amount = Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.max(0, Math.round(msg.amount)));
    const prevWaveMaxHp = fight.bossMaxHp;
    fight.bossHp = Math.max(0, fight.bossHp - amount);
    fight.damageByPlayer[sender.player_id] = (fight.damageByPlayer[sender.player_id] ?? 0) + amount;
    fight.setsByPlayer[sender.player_id] = (fight.setsByPlayer[sender.player_id] ?? 0) + 1;
    if (amount > 0) {
      const timeline = fight.damageTimeline ? [...fight.damageTimeline] : [{ tMs: 0, byPlayer: {} }];
      timeline.push({
        tMs: Math.max(0, now - fight.startedAt),
        byPlayer: { ...fight.damageByPlayer },
      });
      if (timeline.length > 120) {
        const compacted = [timeline[0]];
        for (let i = 1; i < timeline.length - 1; i += 2) {
          compacted.push(timeline[i]);
        }
        compacted.push(timeline[timeline.length - 1]);
        fight.damageTimeline = compacted;
      } else {
        fight.damageTimeline = timeline;
      }
    }

    if (typeof msg.combo === 'number') {
      this.ctx.storage.sql.exec(
        `UPDATE players SET combo = ?, last_seen_at = ? WHERE player_id = ?`,
        msg.combo,
        now,
        sender.player_id,
      );
    }

    // Multi-wave progression: when an intermediate wave hits 0 HP, advance to the next wave
    // synchronously while keeping movesExhaustedByPlayer intact across waves!
    if (fight.bossHp === 0 && fight.waveIndex + 1 < fight.totalWaves) {
      fight.waveIndex += 1;
      const nextWaveMaxHp = fight.waveMaxHps?.[fight.waveIndex] ?? fight.bossMaxHp;
      const nextWaveFoeName = fight.waveFoeNames?.[fight.waveIndex] ?? fight.foeName;
      fight.bossMaxHp = nextWaveMaxHp;
      fight.bossHp = nextWaveMaxHp;
      fight.foeName = nextWaveFoeName;
      fight.parryPhase = 'calm';
      fight.parryByPlayer = {};
      fight.boardHasCounter = {};
      fight.fairnessStalled = false;
      this.saveFight(fight, now);

      const seq = this.bumpRoomSeq(now);
      this.broadcast({
        type: 'BOSS_DAMAGED',
        fromPlayerId: sender.player_id,
        amount,
        bossHp: 0,
        bossMaxHp: prevWaveMaxHp,
        combo: msg.combo,
        isRainbow: msg.isRainbow,
        isPerfect: msg.isPerfect,
        label: msg.label,
        lethal: false,
        seq,
      });
      this.broadcast({
        type: 'WAVE_ADVANCED',
        waveIndex: fight.waveIndex,
        totalWaves: fight.totalWaves,
        foeName: fight.foeName,
        bossHp: fight.bossHp,
        bossMaxHp: fight.bossMaxHp,
        seq,
      });
      return;
    }

    // Pure Brotato Co-Op: KO'd climbers sit out the rest of the fight and revive at 1 ♥ on victory.
    const rescueEvents: CoopServerMessage[] = [];
    const lethal = fight.bossHp === 0;
    if (lethal) {
      fight.outcome = 'victory';
      fight.endedAt = now;
      fight.timerRemainingMs = this.computeLiveFightTimerMs(fight, now);
      fight.timerUpdatedAt = now;
      fight.serverNow = now;
      // Revive any caged climber on fight victory so they can draft rewards & continue
      for (const p of this.getPlayerRows()) {
        if (p.caged === 1) {
          const revivedHearts = Math.max(1, Math.min(COOP_REVIVE_HEARTS, p.max_hearts));
          this.ctx.storage.sql.exec(
            `UPDATE players SET caged = 0, rescue_progress = 0, hearts = ? WHERE player_id = ?`,
            revivedHearts,
            p.player_id,
          );
          rescueEvents.push({
            type: 'PLAYER_REVIVED',
            playerId: p.player_id,
            hearts: revivedHearts,
            reason: 'fight_won',
            seq: 0,
          });
        }
      }
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET phase = 'reward', fight_json = ?, updated_at = ? WHERE id = 1`,
        JSON.stringify(fight),
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
    } else {
      this.saveFight(fight, now);
    }

    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'BOSS_DAMAGED',
      fromPlayerId: sender.player_id,
      amount,
      bossHp: fight.bossHp,
      bossMaxHp: fight.bossMaxHp,
      combo: msg.combo,
      isRainbow: msg.isRainbow,
      isPerfect: msg.isPerfect,
      label: msg.label,
      lethal,
      seq,
    });

    for (const ev of rescueEvents) {
      this.broadcast({ ...ev, seq } as CoopServerMessage);
    }

    if (lethal) {
      const snapshot = this.loadSnapshotOrThrow();
      this.broadcast({
        type: 'FIGHT_ENDED',
        outcome: 'victory',
        reason: 'boss_ko',
        fight,
        nextPhase: 'reward',
        seq,
      });
      this.broadcastSnapshots(snapshot);
    }
  }

  private onParryReport(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'PARRY_REPORT' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') {
      return;
    }
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight for parry update.');
      return;
    }
    if (sender.spectating_fight === 1) {
      return;
    }

    // Counters are strictly player-specific: one player matching/parrying NEVER clears,
    // staggers, or alters another player's enemy counter state. We track per-player
    // parry phases in `fight.parryByPlayer` while still incrementing shared party stats.
    fight.parryByPlayer = { ...(fight.parryByPlayer ?? {}) };

    if (msg.kind === 'windup_start') {
      const durationMs = msg.durationMs ?? msg.msLeft ?? 5000;
      const msLeft = msg.msLeft ?? durationMs;
      fight.parryByPlayer[sender.player_id] = 'windup';
      this.saveFight(fight, now);
      const seq = this.bumpRoomSeq(now);
      this.broadcast({
        type: 'PARRY_SYNC',
        fromPlayerId: sender.player_id,
        kind: 'windup_start',
        parryPhase: 'windup',
        parryMsLeft: msLeft,
        parryDurationMs: durationMs,
        fairnessStalled: false,
        parryStallsUsed: fight.parryStallsUsed,
        boardHasCounter: fight.boardHasCounter,
        parryByPlayer: fight.parryByPlayer,
        playerSpecific: true,
        totalParries: fight.totalParries,
        seq,
      });
      return;
    }

    if (msg.kind === 'windup_expired') {
      const durationMs = msg.durationMs ?? msg.msLeft ?? 8000;
      const msLeft = msg.msLeft ?? durationMs;
      fight.parryByPlayer[sender.player_id] = 'calm';
      this.saveFight(fight, now);
      const seq = this.bumpRoomSeq(now);
      this.broadcast({
        type: 'PARRY_SYNC',
        fromPlayerId: sender.player_id,
        kind: 'windup_expired',
        parryPhase: 'calm',
        parryMsLeft: msLeft,
        parryDurationMs: durationMs,
        fairnessStalled: false,
        parryStallsUsed: fight.parryStallsUsed,
        boardHasCounter: fight.boardHasCounter,
        parryByPlayer: fight.parryByPlayer,
        playerSpecific: true,
        totalParries: fight.totalParries,
        seq,
      });
      return;
    }

    // Player-specific Parry ('parry' | 'perfect') — never cancels/staggers allies' counters
    if (sender.caged === 1) return;

    const staggerMs =
      msg.staggerMs ??
      (msg.kind === 'perfect' ? COOP_PERFECT_PARRY_STAGGER_MS : COOP_DEFAULT_PARRY_STAGGER_MS);

    fight.parryByPlayer[sender.player_id] = 'staggered';
    fight.totalParries += 1;
    // Note: `SYNERGY_DELTA` is the single authoritative source for `fight.synergy.parries`
    // (avoids double-counting every parry when clients report both PARRY_REPORT and SYNERGY_DELTA).
    this.saveFight(fight, now);

    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'PARRY_SYNC',
      fromPlayerId: sender.player_id,
      kind: msg.kind,
      parryPhase: 'staggered',
      parryMsLeft: staggerMs,
      parryDurationMs: staggerMs,
      fairnessStalled: false,
      parryStallsUsed: fight.parryStallsUsed,
      boardHasCounter: fight.boardHasCounter,
      parryByPlayer: fight.parryByPlayer,
      playerSpecific: true,
      totalParries: fight.totalParries,
      seq,
    });
  }

  private onBoardCounterStatus(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'BOARD_COUNTER_STATUS' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') {
      return;
    }
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight for board counter status.');
      return;
    }

    fight.parryByPlayer = { ...(fight.parryByPlayer ?? {}) };
    fight.boardHasCounter[sender.player_id] = msg.hasCounter;
    // Counters are player-specific; each player resolves fairness locally on their own board.
    fight.fairnessStalled = false;

    this.saveFight(fight, now);
    const seq = this.bumpRoomSeq(now);

    this.broadcast({
      type: 'PARRY_SYNC',
      fromPlayerId: sender.player_id,
      kind: 'counter_status',
      parryPhase: fight.parryByPlayer[sender.player_id] ?? 'calm',
      parryMsLeft: fight.parryMsLeft,
      parryDurationMs: fight.parryDurationMs,
      fairnessStalled: false,
      parryStallsUsed: fight.parryStallsUsed,
      boardHasCounter: fight.boardHasCounter,
      parryByPlayer: fight.parryByPlayer,
      playerSpecific: true,
      totalParries: fight.totalParries,
      seq,
    });
  }

  private onSynergyDelta(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SYNERGY_DELTA' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') {
      return;
    }
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight for synergy sync.');
      return;
    }

    for (const [key, delta] of Object.entries(msg.deltas)) {
      if (typeof delta === 'number' && delta > 0) {
        const attr = key as keyof typeof fight.synergy;
        fight.synergy[attr] = (fight.synergy[attr] ?? 0) + delta;
      }
    }

    this.saveFight(fight, now);
    const seq = this.bumpRoomSeq(now);

    this.broadcast({
      type: 'SYNERGY_SYNC',
      fromPlayerId: sender.player_id,
      deltas: msg.deltas,
      synergy: fight.synergy,
      seq,
    });
  }

  private onPlayerHeartUpdate(
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'PLAYER_HEART_UPDATE' }>,
    now: number,
  ): void {
    const maxHearts = typeof msg.maxHearts === 'number' ? msg.maxHearts : sender.max_hearts;
    const rawClampedHearts = Math.max(0, Math.min(maxHearts, msg.hearts));
    const nextCombo = typeof msg.combo === 'number' ? msg.combo : sender.combo;

    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    const inActiveFight = room.phase === 'fight' && fight !== null && fight.outcome === 'active';

    // Spectators and non-participating players do not take fight heart damage or trigger caging.
    if (
      inActiveFight &&
      (sender.spectating_fight === 1 ||
        (fight.activeFighterIds && !fight.activeFighterIds.includes(sender.player_id)))
    ) {
      return;
    }

    // Pure Brotato Co-Op invariant: a caged climber during an active fight MUST stay at 0 hearts
    // until victory revives them — reject non-zero heart updates while caged!
    if (inActiveFight && sender.caged === 1 && rawClampedHearts > 0) {
      return;
    }

    // Outside active fights and defeat, never let a trailing 0-heart packet overwrite a living
    // or newly-revived climber back to 0 hearts.
    const clampedHearts =
      room.phase !== 'fight' && room.phase !== 'defeat' && sender.caged === 0
        ? Math.max(1, rawClampedHearts)
        : rawClampedHearts;

    let newlyCaged = false;
    let cagedFlag = sender.caged;
    let rescueProgress = sender.rescue_progress;

    if (inActiveFight && clampedHearts === 0 && sender.caged === 0) {
      newlyCaged = true;
      cagedFlag = 1;
      rescueProgress = 0;
    }

    this.ctx.storage.sql.exec(
      `UPDATE players
       SET hearts = ?, max_hearts = ?, combo = ?, caged = ?, rescue_progress = ?, last_seen_at = ?
       WHERE player_id = ?`,
      clampedHearts,
      maxHearts,
      nextCombo,
      cagedFlag,
      rescueProgress,
      now,
      sender.player_id,
    );

    const roomMode = this.getRoomMode(room);
    const playersAfter = this.getPlayerRows();
    const defeatEval =
      inActiveFight && fight !== null
        ? this.evaluateActiveFightDefeat(roomMode, fight, playersAfter, now, true)
        : { defeated: false as const, reason: 'both_caged' as const };
    const allFightersDone = defeatEval.defeated;
    const defeatReason: 'both_caged' | 'out_of_moves' = defeatEval.reason;

    if (allFightersDone && fight) {
      fight.outcome = 'defeat';
      fight.defeatReason = defeatReason;
      fight.endedAt = now;
      fight.timerRemainingMs = this.computeLiveFightTimerMs(fight, now);
      fight.timerUpdatedAt = now;
      fight.serverNow = now;
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET phase = 'defeat', fight_json = ?, updated_at = ? WHERE id = 1`,
        JSON.stringify(fight),
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
    } else if (defeatEval.nextGraceExpiryAt !== undefined) {
      void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updatedPlayer = snapshot.players.find(p => p.playerId === sender.player_id)!;

    if (newlyCaged) {
      this.broadcast({
        type: 'PLAYER_CAGED',
        playerId: sender.player_id,
        rescueProgress: 0,
        rescueNeeded: sender.rescue_needed,
        seq,
      });
    }

    this.broadcast({
      type: 'PLAYER_PRESENCE',
      player: updatedPlayer,
      event: 'updated',
      players: snapshot.players,
      seq,
    });

    if (allFightersDone && fight) {
      this.broadcast({
        type: 'FIGHT_ENDED',
        outcome: 'defeat',
        reason: defeatReason,
        fight,
        nextPhase: 'defeat',
        seq,
      });
      this.broadcastSnapshots(snapshot);
    }
  }

  private onFightTimeout(ws: WebSocket, room: RoomStateRow, now: number): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (room.phase !== 'fight' || !fight || fight.outcome !== 'active') {
      // Reconcile racing clients (e.g. local timeout arrived right after ally scored lethal Boss KO)
      if (fight && fight.outcome !== 'active') {
        const identity = this.getSocketIdentity(ws);
        const player = identity ? this.getPlayerRow(identity.playerId) : null;
        if (player) this.sendSnapshotTo(ws, player);
      }
      return;
    }

    // Untimed (move-limited) Adventure fights never time out!
    if (fight.timerSec === 0) {
      const identity = this.getSocketIdentity(ws);
      const player = identity ? this.getPlayerRow(identity.playerId) : null;
      if (player) this.sendSnapshotTo(ws, player);
      return;
    }

    const remainingMs = this.computeLiveFightTimerMs(fight, now);
    if (remainingMs > 0) {
      // Server clock still has time remaining: do NOT end the fight — sync authoritative clock back!
      this.sendToSocket(ws, {
        type: 'TIME_SYNC',
        timerRemainingMs: remainingMs,
        timerSec: fight.timerSec,
        serverNow: now,
        seq: room.seq,
      });
      return;
    }

    fight.outcome = 'defeat';
    fight.defeatReason = 'timeout';
    fight.endedAt = now;
    fight.timerRemainingMs = 0;
    fight.timerUpdatedAt = now;
    fight.serverNow = now;
    this.ctx.storage.sql.exec(
      `UPDATE room_state SET phase = 'defeat', fight_json = ?, updated_at = ? WHERE id = 1`,
      JSON.stringify(fight),
      now,
    );
    this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({
      type: 'FIGHT_ENDED',
      outcome: 'defeat',
      reason: 'timeout',
      fight,
      nextPhase: 'defeat',
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  private onTimeDelta(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'TIME_DELTA' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') return;
    if (room.phase !== 'fight' || !fight) {
      this.sendError(ws, 'INVALID_PHASE', 'No active fight for timer update.');
      return;
    }
    if (sender.caged === 1 || sender.spectating_fight === 1 || fight.timerSec === 0) {
      return;
    }

    const currentRemainingMs = this.computeLiveFightTimerMs(fight, now);
    const deltaMs = Math.round(msg.deltaSec * 1000);
    const nextRemainingMs = Math.max(
      0,
      Math.min(COOP_MAX_FIGHT_TIMER_MS, currentRemainingMs + deltaMs),
    );
    fight.timerRemainingMs = nextRemainingMs;
    fight.timerUpdatedAt = now;
    fight.serverNow = now;
    if (nextRemainingMs > fight.timerSec * 1000) {
      fight.timerSec = Math.ceil(nextRemainingMs / 1000);
    }

    if (nextRemainingMs <= 0) {
      this.saveFight(fight, now);
      this.onFightTimeout(ws, this.getRoomRow() ?? room, now);
      return;
    }

    this.saveFight(fight, now);
    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'TIME_SYNC',
      timerRemainingMs: nextRemainingMs,
      timerSec: fight.timerSec,
      serverNow: now,
      deltaSec: msg.deltaSec,
      fromPlayerId: sender.player_id,
      seq,
    });
  }

  private onSyncPlayerState(
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SYNC_PLAYER_STATE' }>,
    now: number,
  ): void {
    const storedBuild: CoopPlayerBuildState = {
      ...msg.build,
      // Authoritative fighter cannot be mutated mid-climb by a stale client state sync
      fighter:
        room.phase === 'lobby'
          ? msg.build.fighter
          : (sender.fighter as CoopFighterName),
    };

    const maxHearts = Math.max(1, Math.min(50, Math.round(storedBuild.maxHearts)));
    const rawHearts = Math.max(0, Math.min(maxHearts, Math.round(storedBuild.hearts)));
    const hearts =
      room.phase !== 'fight' && room.phase !== 'defeat' && sender.caged === 0
        ? Math.max(1, rawHearts)
        : rawHearts;
    storedBuild.hearts = hearts;
    storedBuild.maxHearts = maxHearts;
    const nextWardrobeJson = storedBuild.wardrobe
      ? JSON.stringify(storedBuild.wardrobe)
      : sender.wardrobe_json;

    if (room.phase !== 'fight') {
      this.ctx.storage.sql.exec(
        `UPDATE players SET build_json = ?, wardrobe_json = ?, hearts = ?, max_hearts = ?, last_seen_at = ? WHERE player_id = ?`,
        JSON.stringify(storedBuild),
        nextWardrobeJson,
        hearts,
        maxHearts,
        now,
        sender.player_id,
      );
    } else {
      this.ctx.storage.sql.exec(
        `UPDATE players SET build_json = ?, wardrobe_json = ?, last_seen_at = ? WHERE player_id = ?`,
        JSON.stringify(storedBuild),
        nextWardrobeJson,
        now,
        sender.player_id,
      );
    }

    // Write-once locked node challenges per player+node so reconnecting never rerolls them
    if (msg.lockedNodeId && msg.lockedChallenges !== undefined) {
      const locked = safeJsonParse<Record<string, unknown>>(room.node_challenges_json, {});
      const key = `${sender.player_id}:${msg.lockedNodeId}`;
      if (!Object.prototype.hasOwnProperty.call(locked, key)) {
        locked[key] = msg.lockedChallenges;
        this.ctx.storage.sql.exec(
          `UPDATE room_state SET node_challenges_json = ?, updated_at = ? WHERE id = 1`,
          JSON.stringify(locked),
          now,
        );
      }
    }
  }

  private onSubmitFightBreakdown(
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SUBMIT_FIGHT_BREAKDOWN' }>,
    now: number,
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (!fight || fight.fightId !== msg.fightId) return;

    fight.breakdownByPlayer = {
      ...(fight.breakdownByPlayer ?? {}),
      [sender.player_id]: msg.breakdown,
    };
    if (msg.breakdown.wardrobe) {
      this.ctx.storage.sql.exec(
        `UPDATE players SET wardrobe_json = ?, last_seen_at = ? WHERE player_id = ?`,
        JSON.stringify(msg.breakdown.wardrobe),
        now,
        sender.player_id,
      );
    }
    this.saveFight(fight, now);
    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'FIGHT_BREAKDOWN_UPDATED',
      fightId: fight.fightId,
      playerId: sender.player_id,
      breakdown: msg.breakdown,
      seq,
    });
  }

  private onSendGift(
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SEND_GIFT' }>,
    now: number,
  ): void {
    const players = this.getPlayerRows();
    const others = players.filter(p => p.player_id !== sender.player_id);
    const isHealGift =
      msg.kind === 'heal' ||
      (msg.kind === 'shop_gift' && msg.shopGift?.giftType === 'heal');

    let target = msg.targetPlayerId
      ? others.find(p => p.player_id === msg.targetPlayerId)
      : undefined;

    if (!target && others.length > 0) {
      if (isHealGift) {
        const uncaged = others.filter(p => p.caged === 0);
        const candidates = uncaged.length > 0 ? uncaged : others;
        const connected = candidates.filter(p => p.connected === 1);
        const pool = connected.length > 0 ? connected : candidates;
        target = [...pool].sort((a, b) => {
          const aCanHeal = a.max_hearts > 1 && a.hearts < a.max_hearts ? 0 : 1;
          const bCanHeal = b.max_hearts > 1 && b.hearts < b.max_hearts ? 0 : 1;
          if (aCanHeal !== bCanHeal) return aCanHeal - bCanHeal;
          const aGlass = a.max_hearts <= 1 ? 1 : 0;
          const bGlass = b.max_hearts <= 1 ? 1 : 0;
          if (aGlass !== bGlass) return aGlass - bGlass;
          const aRatio = a.hearts / Math.max(1, a.max_hearts);
          const bRatio = b.hearts / Math.max(1, b.max_hearts);
          return aRatio - bRatio;
        })[0];
      } else {
        target = others.find(p => p.connected === 1) ?? others[0];
      }
    }

    if (!target) return;

    // Apply authoritative heart heal for heal gifts / shop heal gifts when target is uncaged
    let healedTarget = false;

    if (isHealGift && target.caged === 0) {
      const healAmount = msg.shopGift?.healAmount ?? 1;
      const nextHearts = Math.min(target.max_hearts, target.hearts + healAmount);
      if (nextHearts !== target.hearts) {
        this.ctx.storage.sql.exec(
          `UPDATE players SET hearts = ? WHERE player_id = ?`,
          nextHearts,
          target.player_id,
        );
        healedTarget = true;
      }
    }

    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'GIFT_RECEIVED',
      fromPlayerId: sender.player_id,
      toPlayerId: target.player_id,
      kind: msg.kind,
      shopGift: msg.shopGift,
      label: msg.label,
      seq,
    });

    if (healedTarget) {
      const snapshot = this.loadSnapshotOrThrow();
      const updatedTarget = snapshot.players.find(p => p.playerId === target.player_id)!;
      this.broadcast({
        type: 'PLAYER_PRESENCE',
        player: updatedTarget,
        event: 'updated',
        players: snapshot.players,
        seq,
      });
    }
  }

  private onEmote(
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'EMOTE' }>,
    now: number,
  ): void {
    const seq = this.bumpRoomSeq(now);
    this.broadcast({
      type: 'EMOTE_RECEIVED',
      fromPlayerId: sender.player_id,
      emote: msg.emote,
      text: msg.text,
      sentAt: now,
      seq,
    });
  }

  private onSetPhase(
    ws: WebSocket,
    room: RoomStateRow,
    sender: PlayerRow,
    msg: Extract<CoopClientMessage, { type: 'SET_PHASE' }>,
    now: number,
  ): void {
    const players = this.getPlayerRows();
    if (!this.isEffectiveLeader(sender, players)) {
      this.sendError(ws, 'NOT_HOST', 'Only the host can change room phase directly.');
      return;
    }

    const fromPhase = room.phase as CoopPhase;
    const nextAct = typeof msg.act === 'number' ? msg.act : room.act;
    const nextFloor = typeof msg.floor === 'number' ? msg.floor : room.floor;
    const nextNodeId =
      msg.currentNodeId !== undefined ? msg.currentNodeId : room.current_node_id;
    const existingFight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    const preserveFight =
      msg.phase === 'victory' ||
      msg.phase === 'defeat' ||
      (msg.phase === 'fight' &&
        fromPhase === 'fight' &&
        existingFight !== null &&
        existingFight.outcome === 'active' &&
        (nextNodeId === null || existingFight.nodeId === nextNodeId));
    const resetFight = preserveFight ? room.fight_json : null;

    this.ctx.storage.sql.exec(
      `UPDATE room_state
       SET phase = ?, act = ?, floor = ?, current_node_id = ?, fight_json = ?, updated_at = ?
       WHERE id = 1`,
      msg.phase,
      nextAct,
      nextFloor,
      nextNodeId,
      resetFight,
      now,
    );

    if (msg.phase === 'lobby') {
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET node_challenges_json = '{}' WHERE id = 1`,
      );
      this.ctx.storage.sql.exec(
        `UPDATE players SET ready = 0, phase_ready = 0, spectating_fight = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, hearts = max_hearts, combo = 0, build_json = NULL`,
      );
    } else if (msg.phase !== 'fight' && msg.phase !== 'defeat') {
      this.ctx.storage.sql.exec(
        `UPDATE players SET phase_ready = 0, spectating_fight = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, hearts = CASE WHEN hearts <= 0 THEN 1 ELSE hearts END`,
      );
    } else {
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL`);
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({
      type: 'PHASE_ADVANCED',
      fromPhase,
      toPhase: msg.phase,
      act: snapshot.act,
      floor: snapshot.floor,
      seq,
    });
    this.broadcastSnapshots(snapshot);
  }

  // -------------------------------------------------------------------------
  // SQLite & Broadcast Helpers
  // -------------------------------------------------------------------------

  private getRoomMode(room: RoomStateRow): CoopRoomMode {
    return room.mode === 'adventure' ? 'adventure' : 'summit';
  }

  private getActiveFightParticipants(
    roomMode: CoopRoomMode,
    fight: CoopFightSnapshot,
    players: PlayerRow[],
  ): PlayerRow[] {
    if (roomMode !== 'adventure') {
      return players;
    }
    const activeIds = fight.activeFighterIds ? new Set(fight.activeFighterIds) : null;
    return players.filter(
      p => p.spectating_fight === 0 && (!activeIds || activeIds.has(p.player_id)),
    );
  }

  private evaluateActiveFightDefeat(
    roomMode: CoopRoomMode,
    fight: CoopFightSnapshot,
    players: PlayerRow[],
    now: number,
    respectReconnectGrace: boolean,
  ): {
    defeated: boolean;
    reason: 'both_caged' | 'out_of_moves';
    nextGraceExpiryAt?: number;
  } {
    const participants = this.getActiveFightParticipants(roomMode, fight, players);
    const isDone = (p: PlayerRow) =>
      p.caged === 1 || Boolean(fight.movesExhaustedByPlayer?.[p.player_id]);
    const connectedParticipants = participants.filter(p => p.connected === 1);
    const freshDisconnected = respectReconnectGrace
      ? participants.filter(
          p => p.connected === 0 && now - p.last_seen_at < ACTIVE_FIGHT_DISCONNECT_GRACE_MS,
        )
      : [];
    const considered = [...connectedParticipants, ...freshDisconnected];
    if (considered.length === 0) {
      return { defeated: false, reason: 'both_caged' };
    }
    if (considered.every(isDone)) {
      const reason: 'both_caged' | 'out_of_moves' = considered.every(p => p.caged === 1)
        ? 'both_caged'
        : 'out_of_moves';
      return { defeated: true, reason };
    }
    // If every connected participant is done and defeat is only deferred by a disconnected
    // teammate within the 15s grace window, compute the earliest expiry so DO alarm re-checks it!
    if (
      respectReconnectGrace &&
      connectedParticipants.length > 0 &&
      connectedParticipants.every(isDone) &&
      freshDisconnected.length > 0
    ) {
      const activeFresh = freshDisconnected.filter(p => !isDone(p));
      if (activeFresh.length > 0) {
        const nextGraceExpiryAt = Math.min(
          ...activeFresh.map(p => p.last_seen_at + ACTIVE_FIGHT_DISCONNECT_GRACE_MS),
        );
        return { defeated: false, reason: 'both_caged', nextGraceExpiryAt };
      }
    }
    return { defeated: false, reason: 'both_caged' };
  }

  private checkActiveFightDefeatAfterRosterChange(
    room: RoomStateRow,
    now: number,
    opts?: { respectReconnectGrace?: boolean },
  ): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (!fight || fight.outcome !== 'active') return;
    const roomMode = this.getRoomMode(room);
    const respectGrace = Boolean(opts?.respectReconnectGrace);
    const defeatEval = this.evaluateActiveFightDefeat(
      roomMode,
      fight,
      this.getPlayerRows(),
      now,
      respectGrace,
    );
    if (defeatEval.defeated) {
      const defeatReason = defeatEval.reason;
      fight.outcome = 'defeat';
      fight.defeatReason = defeatReason;
      fight.endedAt = now;
      fight.timerRemainingMs = this.computeLiveFightTimerMs(fight, now);
      fight.timerUpdatedAt = now;
      fight.serverNow = now;
      this.ctx.storage.sql.exec(
        `UPDATE room_state SET phase = 'defeat', fight_json = ?, updated_at = ? WHERE id = 1`,
        JSON.stringify(fight),
        now,
      );
      this.ctx.storage.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
      const defeatSeq = this.bumpRoomSeq(now);
      const defeatSnap = this.loadSnapshotOrThrow();
      this.broadcast({
        type: 'FIGHT_ENDED',
        outcome: 'defeat',
        reason: defeatReason,
        fight,
        nextPhase: 'defeat',
        seq: defeatSeq,
      });
      this.broadcastSnapshots(defeatSnap);
    } else if (defeatEval.nextGraceExpiryAt !== undefined) {
      void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);
    }
  }

  private reapExpiredAdventurePlayers(now: number): boolean {
    const players = this.getPlayerRows();
    const expired = players.filter(
      p => p.connected === 0 && now - p.last_seen_at > COOP_RECONNECT_GRACE_MS,
    );
    if (expired.length === 0) return false;

    const expiredHost = expired.some(p => p.role === 'host');
    for (const p of expired) {
      this.ctx.storage.sql.exec(`DELETE FROM players WHERE player_id = ?`, p.player_id);
    }

    let promotedHostId: string | null = null;
    const remaining = this.getPlayerRows();
    if ((expiredHost || !remaining.some(p => p.role === 'host')) && remaining.length > 0) {
      const nextHost = remaining.find(p => p.connected === 1) ?? remaining[0];
      this.ctx.storage.sql.exec(
        `UPDATE players SET role = 'host' WHERE player_id = ?`,
        nextHost.player_id,
      );
      promotedHostId = nextHost.player_id;
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    for (const exp of expired) {
      this.broadcast({
        type: 'PLAYER_PRESENCE',
        player: { ...this.rowToPlayerInfo(exp), connected: false },
        event: 'disconnected',
        players: snapshot.players,
        seq,
      });
    }
    if (promotedHostId) {
      const promotedInfo = snapshot.players.find(p => p.playerId === promotedHostId);
      if (promotedInfo) {
        this.broadcast({
          type: 'PLAYER_PRESENCE',
          player: promotedInfo,
          event: 'updated',
          players: snapshot.players,
          seq,
        });
      }
    }
    if (remaining.length > 0) {
      this.broadcastSnapshots(snapshot);
    }
    const room = this.getRoomRow();
    if (room && room.phase === 'fight') {
      this.checkActiveFightDefeatAfterRosterChange(room, now, { respectReconnectGrace: true });
    }
    return true;
  }

  private ensureRoomRow(
    code: string,
    now: number,
    mode: CoopRoomMode = 'summit',
  ): RoomStateRow {
    const existing = this.getRoomRow();
    if (existing) return existing;

    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (
        id, code, mode, adventure_level_id, phase, seed, ascension, theme_packs, act, floor,
        current_node_id, created_at, updated_at, seq, fight_json
      ) VALUES (1, ?, ?, NULL, 'lobby', ?, 0, '[]', 1, 1, NULL, ?, ?, 1, NULL)`,
      code,
      mode,
      generateSeed(),
      now,
      now,
    );
    return this.getRoomRow()!;
  }

  private getRoomRow(): RoomStateRow | null {
    const rows = this.ctx.storage.sql
      .exec<RoomStateRow>(`SELECT * FROM room_state WHERE id = 1`)
      .toArray();
    return rows[0] ?? null;
  }

  private getPlayerRows(): PlayerRow[] {
    return this.ctx.storage.sql
      .exec<PlayerRow>(`SELECT * FROM players ORDER BY joined_order ASC`)
      .toArray();
  }

  private getPlayerRow(playerId: string): PlayerRow | null {
    const rows = this.ctx.storage.sql
      .exec<PlayerRow>(`SELECT * FROM players WHERE player_id = ?`, playerId)
      .toArray();
    return rows[0] ?? null;
  }

  private saveFight(fight: CoopFightSnapshot, now: number): void {
    this.ctx.storage.sql.exec(
      `UPDATE room_state SET fight_json = ?, updated_at = ? WHERE id = 1`,
      JSON.stringify(fight),
      now,
    );
  }

  private bumpRoomSeq(now: number): number {
    const rows = this.ctx.storage.sql
      .exec<{ seq: number }>(
        `UPDATE room_state SET seq = seq + 1, updated_at = ? WHERE id = 1 RETURNING seq`,
        now,
      )
      .toArray();
    return rows[0]?.seq ?? 1;
  }

  private isEffectiveLeader(sender: PlayerRow, players: PlayerRow[]): boolean {
    if (sender.role === 'host') return true;
    const hostConnected = players.some(p => p.role === 'host' && p.connected === 1);
    if (hostConnected) return false;
    const firstConnected = players.find(p => p.connected === 1);
    return firstConnected?.player_id === sender.player_id;
  }

  private buildMapVotes(players: PlayerRow[]): Record<string, string | null> {
    const votes: Record<string, string | null> = {};
    for (const p of players) {
      votes[p.player_id] = p.voted_node_id;
    }
    return votes;
  }

  private buildPhaseReady(players: PlayerRow[]): Record<string, boolean> {
    const ready: Record<string, boolean> = {};
    for (const p of players) {
      ready[p.player_id] = p.phase_ready === 1;
    }
    return ready;
  }

  private computeLiveFightTimerMs(fight: CoopFightSnapshot, now: number): number {
    const baseMs =
      typeof fight.timerRemainingMs === 'number'
        ? fight.timerRemainingMs
        : fight.timerSec * 1000;
    if (fight.outcome !== 'active') {
      return Math.max(0, Math.round(baseMs));
    }
    const updatedAt = fight.timerUpdatedAt ?? fight.startedAt;
    const elapsedMs = Math.max(0, now - updatedAt);
    return Math.max(0, Math.round(baseMs - elapsedMs));
  }

  private rowToPlayerInfo(row: PlayerRow): CoopPlayerInfo {
    const build = safeJsonParse<CoopPlayerBuildState | null>(row.build_json, null);
    const wardrobe =
      safeJsonParse<CoopWardrobeLoadout | null>(row.wardrobe_json, null) ??
      build?.wardrobe ??
      null;
    const highlights = build?.highlights ?? undefined;
    return {
      playerId: row.player_id,
      role: row.role as CoopRole,
      name: row.name,
      fighter: row.fighter as CoopFighterName,
      ready: row.ready === 1,
      connected: row.connected === 1,
      lastSeenAt: row.last_seen_at,
      hearts: row.hearts,
      maxHearts: row.max_hearts,
      combo: row.combo,
      caged: row.caged === 1,
      rescueProgress: row.rescue_progress,
      rescueNeeded: row.rescue_needed,
      votedNodeId: row.voted_node_id,
      phaseReady: row.phase_ready === 1,
      spectatingFight: row.spectating_fight === 1,
      ...(build ? { build } : {}),
      ...(wardrobe ? { wardrobe } : {}),
      ...(highlights ? { highlights } : {}),
    };
  }

  private buildSnapshot(room: RoomStateRow, players: PlayerRow[]): CoopRoomSnapshot {
    const now = Date.now();
    const mode = this.getRoomMode(room);
    const rawFight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    const fight: CoopFightSnapshot | null = rawFight
      ? {
          ...rawFight,
          timerRemainingMs: this.computeLiveFightTimerMs(rawFight, now),
          timerUpdatedAt: now,
          serverNow: now,
        }
      : null;
    const lockedNodeChallenges = safeJsonParse<Record<string, unknown>>(
      room.node_challenges_json,
      {},
    );
    return {
      code: room.code,
      mode,
      ...(room.adventure_level_id !== null
        ? { adventureLevelId: room.adventure_level_id }
        : mode === 'adventure'
          ? { adventureLevelId: null }
          : {}),
      phase: room.phase as CoopPhase,
      createdAt: room.created_at,
      updatedAt: room.updated_at,
      seed: room.seed,
      ascension: room.ascension,
      themePacks: safeJsonParse<CoopThemePackId[]>(room.theme_packs, []),
      act: room.act,
      floor: room.floor,
      currentNodeId: room.current_node_id,
      players: players.map(p => this.rowToPlayerInfo(p)),
      mapVotes: this.buildMapVotes(players),
      phaseReady: this.buildPhaseReady(players),
      ...(Object.keys(lockedNodeChallenges).length > 0 ? { lockedNodeChallenges } : {}),
      fight,
      seq: room.seq,
    };
  }

  private loadSnapshotOrThrow(): CoopRoomSnapshot {
    const room = this.getRoomRow();
    if (!room) {
      throw new Error('CoopRoom state missing.');
    }
    return this.buildSnapshot(room, this.getPlayerRows());
  }

  private getSocketIdentity(ws: WebSocket): SocketAttachment | null {
    const attached = ws.deserializeAttachment() as SocketAttachment | null | undefined;
    if (attached && typeof attached.playerId === 'string') {
      return attached;
    }
    const tags = this.ctx.getTags(ws);
    if (tags.length > 0 && tags[0] !== 'rejected') {
      const player = this.getPlayerRow(tags[0]);
      const room = this.getRoomRow();
      if (player && room) {
        return {
          playerId: player.player_id,
          sessionToken: player.session_token,
          code: room.code,
        };
      }
    }
    return null;
  }

  private sendToSocket(ws: WebSocket, msg: CoopServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket already closing */
    }
  }

  private sendError(ws: WebSocket, code: CoopErrorCode, message: string): void {
    this.sendToSocket(ws, { type: 'ERROR', code, message });
  }

  private sendSnapshotTo(ws: WebSocket, player: PlayerRow): void {
    const snapshot = this.loadSnapshotOrThrow();
    this.sendToSocket(ws, {
      type: 'SNAPSHOT',
      snapshot,
      yourPlayerId: player.player_id,
      sessionToken: player.session_token,
    });
  }

  private broadcastSnapshots(snapshot: CoopRoomSnapshot): void {
    const playersById = new Map(this.getPlayerRows().map(p => [p.player_id, p]));
    for (const ws of this.ctx.getWebSockets()) {
      const identity = this.getSocketIdentity(ws);
      if (!identity) continue;
      const player = playersById.get(identity.playerId);
      if (!player) continue;
      this.sendToSocket(ws, {
        type: 'SNAPSHOT',
        snapshot,
        yourPlayerId: player.player_id,
        sessionToken: player.session_token,
      });
    }
  }

  private broadcast(msg: CoopServerMessage, exclude?: WebSocket): void {
    const serialized = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      if (this.ctx.getTags(ws).includes('rejected')) continue;
      try {
        ws.send(serialized);
      } catch {
        /* ignore closed sockets */
      }
    }
  }

  private async scheduleGraceAlarmIfEarlier(now: number, wakeAt: number): Promise<void> {
    const clampedWake = Math.max(now + 100, Math.min(wakeAt, now + COOP_ROOM_IDLE_TTL_MS));
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > clampedWake) {
      await this.ctx.storage.setAlarm(clampedWake);
    }
  }

  private async scheduleIdleCleanup(now: number): Promise<void> {
    let target = now + COOP_ROOM_IDLE_TTL_MS;
    const room = this.getRoomRow();
    if (room && room.phase === 'fight') {
      const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
      if (fight && fight.outcome === 'active') {
        const defeatEval = this.evaluateActiveFightDefeat(
          this.getRoomMode(room),
          fight,
          this.getPlayerRows(),
          now,
          true,
        );
        if (defeatEval.nextGraceExpiryAt !== undefined) {
          target = Math.max(now + 100, Math.min(target, defeatEval.nextGraceExpiryAt + 100));
        }
      }
    }
    await this.ctx.storage.setAlarm(target);
  }
}
