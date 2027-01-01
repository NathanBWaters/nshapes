import { DurableObject } from 'cloudflare:workers';
import {
  COOP_CAGE_RESCUE_SETS, COOP_DEFAULT_MAX_HEARTS, COOP_FIGHTER_NAMES, COOP_LAB_MAX_HINTS,
  COOP_MAX_CUMULATIVE_TIME_BONUS_MS, COOP_MAX_FIGHT_TIMER_MS, COOP_MAX_FIGHT_TIMER_SEC,
  COOP_MAX_GIFT_HEAL_AMOUNT, COOP_MAX_GIFT_WEAPON_LEVEL, COOP_MAX_PLAYERS,
  COOP_MAX_SINGLE_HIT_DAMAGE, COOP_MIN_BOSS_HP, COOP_RECONNECT_GRACE_MS, COOP_REVIVE_HEARTS,
  COOP_ROOM_IDLE_TTL_MS, computeCoopChronoState, computeCoopPartyRequiredTraits,
  createEmptySynergyCounters, defaultNextPhaseAfterBarrier,
  isCoopRoomMode, mapNodeKindToPhase, normalizeRoomCode, parseClientMessage,
  parseWireFighterName, type CoopClientMessage, type CoopErrorCode, type CoopFighterName,
  type CoopFightSnapshot, type CoopPhase, type CoopPlayerBuildState, type CoopPlayerInfo,
  type CoopRole, type CoopRoomMode, type CoopRoomSnapshot, type CoopServerMessage,
  type CoopShopGiftPayload, type CoopThemePackId, type CoopWardrobeLoadout,
} from '../../../src/coop/protocol';
import { safeDisplayNameForViewer } from '../../../src/social/username';
import { ensureColumns, generateId, safeJsonParse, sqlAll, sqlOne } from './shared';

export interface Env {
  COOP_ROOM: DurableObjectNamespace<CoopRoom>;
}

/** Unified reconnect grace window for active-fight disconnect/defeat evaluation (re-checked via DO alarm upon expiry). */
const ACTIVE_FIGHT_DISCONNECT_GRACE_MS = COOP_RECONNECT_GRACE_MS;
/** Maximum cumulative timer extension allowed via duplicate Hourglass START_FIGHT reconciliation above the fight's initial clock. */
const MAX_START_FIGHT_TIMER_TOPUP_SEC = 60;
/** Maximum negative clock adjustment accepted in a single TIME_DELTA message. */
const MAX_NEGATIVE_TIME_DELTA_SEC = 20;
/** Shared party timer bonus granted by a Summit Peak (`mode: 'lab'`) `cleanse` combat gift (`+1 Shield & +6s`). */
const LAB_CLEANSE_GIFT_TIME_BONUS_SEC = 6;
const MAX_COMBAT_GIFTS_PER_FIGHT = 12;
const MAX_SHOP_GIFTS_PER_STOP = 4;
const MAX_CAMPFIRE_GIFTS_PER_STOP = 1;
/** Window after POST /room during which the room accepts initial WS joins before any players connect. */
const FRESH_ROOM_JOIN_WINDOW_MS = 60_000;

type SqlRow = Record<string, SqlStorageValue>;
type Msg<T extends CoopClientMessage['type']> = Extract<CoopClientMessage, { type: T }>;
interface SocketAttachment { playerId: string; sessionToken: string; code: string }
type RoomStateRow = SqlRow & {
  id: number; code: string; mode: string; adventure_level_id: string | null; phase: string;
  seed: number; ascension: number; theme_packs: string; act: number; floor: number;
  current_node_id: string | null; created_at: number; updated_at: number; seq: number;
  fight_json: string | null; node_challenges_json: string | null; stop_gifts_json: string | null;
};
type PlayerRow = SqlRow & {
  player_id: string; role: string; name: string; fighter: string; session_token: string;
  ready: number; connected: number; last_seen_at: number; hearts: number; max_hearts: number;
  combo: number; caged: number; rescue_progress: number; rescue_needed: number;
  voted_node_id: string | null; phase_ready: number; spectating_fight: number;
  joined_order: number; build_json: string | null; wardrobe_json: string | null;
};

const BARRIER_PHASES: ReadonlySet<CoopPhase> = new Set(['preview', 'reward', 'shop', 'campfire', 'event', 'treasure', 'act_clear']);
const ALLOWED_BARRIER_NEXT_PHASES: Readonly<Record<CoopPhase, readonly CoopPhase[]>> = {
  lobby: [], map: [], preview: ['fight'], fight: [], reward: ['map', 'victory'],
  shop: ['map', 'fight'], campfire: ['map'], event: ['map'], treasure: ['map'],
  act_clear: ['map', 'victory'], victory: [], defeat: [],
};
const ALLOWED_MAP_NODE_NEXT_PHASES: ReadonlySet<CoopPhase> = new Set(['preview', 'fight', 'shop', 'campfire', 'event', 'treasure']);
const ALLOWED_ADVENTURE_START_PHASES: ReadonlySet<string> = new Set(['preview', 'map', 'reward', 'defeat', 'victory', 'fight']);
const ALLOWED_LAB_START_PHASES: ReadonlySet<string> = new Set(['fight', 'shop', 'lobby', 'victory', 'defeat']);
const ALLOWED_SET_PHASE_TRANSITIONS: Readonly<Record<CoopPhase, ReadonlySet<CoopPhase>>> = {
  lobby: new Set(['lobby', 'map']),
  map: new Set(['map', 'preview', 'shop', 'campfire', 'event', 'treasure', 'lobby', 'defeat']),
  preview: new Set(['preview', 'map', 'fight', 'lobby']),
  fight: new Set(['fight', 'reward', 'victory', 'defeat', 'map', 'lobby']),
  reward: new Set(['reward', 'map', 'act_clear', 'victory', 'preview', 'lobby']),
  shop: new Set(['shop', 'map', 'preview', 'lobby', 'defeat']),
  campfire: new Set(['campfire', 'map', 'preview', 'lobby', 'defeat']),
  event: new Set(['event', 'map', 'preview', 'lobby', 'defeat']),
  treasure: new Set(['treasure', 'map', 'preview', 'lobby', 'defeat']),
  act_clear: new Set(['act_clear', 'map', 'victory', 'lobby']),
  victory: new Set(['victory', 'map', 'preview', 'shop', 'lobby']),
  defeat: new Set(['defeat', 'map', 'preview', 'lobby']),
};
const DEFAULT_GUEST_FIGHTERS: readonly CoopFighterName[] = COOP_FIGHTER_NAMES;

const isSummitBossNodeId = (nodeId: string | null): boolean =>
  Boolean(nodeId && (/^a\d+-r8-c\d+$/i.test(nodeId) || /(?:^|-)boss(?:$|-)/i.test(nodeId)));

const parseLabFloorFromNodeId = (nodeId: string | null | undefined): number | null => {
  if (!nodeId) return null;
  const match = /^lab-f(\d+)/i.exec(nodeId);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(999, parsed) : null;
};

function generateSeed(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return (bytes[0] & 0x7fffffff) || 1;
}

export class CoopRoom extends DurableObject<Env> {
  private get sql(): SqlStorage { return this.ctx.storage.sql; }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Edge-level ping/pong auto-response so idle heartbeats never wake the DO.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => { this.initSchema(); });
  }

  private initSchema(): void {
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1), code TEXT NOT NULL, mode TEXT NOT NULL DEFAULT 'summit',
        adventure_level_id TEXT, phase TEXT NOT NULL, seed INTEGER NOT NULL, ascension INTEGER NOT NULL,
        theme_packs TEXT NOT NULL, act INTEGER NOT NULL, floor INTEGER NOT NULL, current_node_id TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, seq INTEGER NOT NULL,
        fight_json TEXT, node_challenges_json TEXT, stop_gifts_json TEXT
      );
      CREATE TABLE IF NOT EXISTS players (
        player_id TEXT PRIMARY KEY, role TEXT NOT NULL, name TEXT NOT NULL, fighter TEXT NOT NULL,
        session_token TEXT NOT NULL, ready INTEGER NOT NULL, connected INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
        hearts INTEGER NOT NULL, max_hearts INTEGER NOT NULL, combo INTEGER NOT NULL, caged INTEGER NOT NULL,
        rescue_progress INTEGER NOT NULL, rescue_needed INTEGER NOT NULL, voted_node_id TEXT,
        phase_ready INTEGER NOT NULL, spectating_fight INTEGER NOT NULL DEFAULT 0, joined_order INTEGER NOT NULL,
        build_json TEXT, wardrobe_json TEXT
      );
      CREATE TABLE IF NOT EXISTS banned_identities (
        key TEXT PRIMARY KEY, banned_at INTEGER NOT NULL
      );
    `);
    ensureColumns(this.sql, 'room_state', [
      ['node_challenges_json', 'TEXT'], ['mode', "TEXT NOT NULL DEFAULT 'summit'"], ['adventure_level_id', 'TEXT'], ['stop_gifts_json', 'TEXT'],
    ]);
    ensureColumns(this.sql, 'players', [
      ['build_json', 'TEXT'], ['wardrobe_json', 'TEXT'], ['spectating_fight', 'INTEGER NOT NULL DEFAULT 0'],
    ]);
  }

  async initRoom(rawCode: string, rawMode?: CoopRoomMode): Promise<{ initialized: boolean; code: string; mode: CoopRoomMode }> {
    const code = normalizeRoomCode(rawCode);
    if (!code) throw new Error(`Invalid room code: ${rawCode}`);
    const mode: CoopRoomMode = isCoopRoomMode(rawMode) ? rawMode : 'summit';
    const now = Date.now();
    const existing = this.getRoomRow();
    const existingFresh = existing !== null && existing.seq === 1 && now - existing.created_at <= FRESH_ROOM_JOIN_WINDOW_MS;
    if (existing && (this.getPlayerRows().length > 0 || existingFresh)) {
      return { initialized: false, code: existing.code, mode: this.getRoomMode(existing) };
    }
    this.insertFreshRoom(code, mode, now);
    await this.scheduleIdleCleanup(now);
    return { initialized: true, code, mode };
  }

  async getRoomSnapshot(): Promise<CoopRoomSnapshot | null> {
    const row = this.getRoomRow();
    return row ? this.buildSnapshot(row, this.getPlayerRows()) : null;
  }

  // -------------------------------------------------------------------------
  // HTTP -> WebSocket Upgrade Handler
  // -------------------------------------------------------------------------

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json({ error: 'Unable to open a live co-op connection.' }, { status: 426 });
    }
    const url = new URL(request.url);
    const match = /^\/room\/([^/]+)\/ws\/?$/i.exec(url.pathname);
    let rawCode: string | null = url.searchParams.get('code');
    if (match) {
      try { rawCode = decodeURIComponent(match[1]); } catch { return Response.json({ error: 'Please enter a valid 4-character room code.' }, { status: 400 }); }
    }
    const code = normalizeRoomCode(rawCode);
    if (!code) return Response.json({ error: 'Please enter a valid 4-character room code.' }, { status: 400 });

    const now = Date.now();
    const joinOnly = url.searchParams.get('joinOnly') === '1' || url.searchParams.get('joinOnly') === 'true';
    const allowCreate = !joinOnly && (url.searchParams.get('create') === '1' || url.searchParams.get('create') === 'true');
    let existingRoom = this.getRoomRow();
    if (existingRoom && this.getRoomMode(existingRoom) === 'adventure') {
      this.reapExpiredAdventurePlayers(now);
      existingRoom = this.getRoomRow();
    }
    const existingPlayers = existingRoom ? this.getPlayerRows() : [];
    const freshlyInitialized = existingRoom !== null && existingRoom.seq === 1 && now - existingRoom.created_at <= FRESH_ROOM_JOIN_WINDOW_MS;
    if (!allowCreate && (!existingRoom || (existingPlayers.length === 0 && !freshlyInitialized))) {
      const [client, server] = Object.values(new WebSocketPair());
      return this.rejectSocket(
        client, server, 'ROOM_NOT_FOUND',
        `Room ${code} not found. Double-check the 4-character code or create a new room.`,
        4005, 'ROOM_NOT_FOUND',
      );
    }

    const rawQueryMode = url.searchParams.get('mode');
    const queryMode = isCoopRoomMode(rawQueryMode) ? rawQueryMode : undefined;
    let roomRow = this.ensureRoomRow(code, now, queryMode ?? 'summit');
    if (!joinOnly && queryMode && roomRow.phase === 'lobby' && this.getPlayerRows().length === 0 && roomRow.mode !== queryMode) {
      this.sql.exec(`UPDATE room_state SET mode = ?, updated_at = ? WHERE id = 1`, queryMode, now);
      roomRow = this.getRoomRow()!;
    }
    const roomMode = this.getRoomMode(roomRow);

    if (joinOnly && queryMode && roomMode !== queryMode) {
      const [client, server] = Object.values(new WebSocketPair());
      const actualLabel = roomMode === 'adventure' ? 'Adventure Mode' : roomMode === 'lab' ? 'Summit Peak' : 'Starfall Summit';
      return this.rejectSocket(
        client, server, 'INVALID_PHASE',
        `Room ${code} is a ${actualLabel} party — open ${actualLabel} to join it.`,
        4007, 'WRONG_MODE',
      );
    }

    const requestedPlayerId = (url.searchParams.get('playerId')?.trim() || `p_${generateId('tok').slice(0, 8)}`).slice(0, 64);
    const rawName = (url.searchParams.get('name')?.trim() || 'Climber').slice(0, 32);
    const name = safeDisplayNameForViewer(rawName);
    const parsedQueryFighter = parseWireFighterName(url.searchParams.get('fighter'));
    const requestedFighter: CoopFighterName = parsedQueryFighter ?? 'Orange Tabby';
    const providedToken = url.searchParams.get('sessionToken')?.trim() || null;
    const [client, server] = Object.values(new WebSocketPair());

    if (this.isBannedIdentity(requestedPlayerId, providedToken)) {
      return this.rejectSocket(
        client, server, 'KICKED_BY_HOST',
        'You were removed from this party by the host.',
        4004, 'KICKED_BY_HOST',
      );
    }

    if (roomMode === 'adventure') {
      this.reapExpiredAdventurePlayers(now);
      roomRow = this.getRoomRow() ?? roomRow;
    }

    const players = this.getPlayerRows();
    const existingById = players.find(p => p.player_id === requestedPlayerId);
    const existingByToken = providedToken ? players.find(p => p.session_token === providedToken) : undefined;
    if (existingById) {
      if (!providedToken || providedToken !== existingById.session_token) {
        return this.rejectSocket(
          client, server, 'INVALID_MESSAGE',
          'Could not verify your co-op session token. Rejoin from your original session or create a new party.',
          4006, 'UNAUTHORIZED_RECONNECT',
        );
      }
    }
    const existingPlayer = existingById ?? existingByToken;
    const playerId = existingPlayer ? existingPlayer.player_id : requestedPlayerId;

    if (!existingPlayer && (roomMode === 'summit' || roomMode === 'lab') && roomRow.phase !== 'lobby') {
      const modeLabel = roomMode === 'lab' ? 'Summit Peak' : 'Starfall Summit';
      return this.rejectSocket(
        client, server, 'INVALID_PHASE',
        `This ${modeLabel} Co-Op climb is already in progress. Rejoin from your original climber session.`,
        4003, 'CLIMB_IN_PROGRESS',
      );
    }

    let activePlayers = players;
    if (!existingPlayer && (roomMode === 'summit' || roomMode === 'lab') && roomRow.phase === 'lobby' && players.length >= COOP_MAX_PLAYERS) {
      const expired = players.find(p => p.connected === 0 && now - p.last_seen_at > COOP_RECONNECT_GRACE_MS);
      if (expired) {
        this.sql.exec(`DELETE FROM players WHERE player_id = ?`, expired.player_id);
        activePlayers = this.getPlayerRows();
        if (expired.role === 'host' && activePlayers.length > 0) {
          this.promoteHostIfNeeded(activePlayers, false);
          activePlayers = this.getPlayerRows();
        }
      }
    }

    if (!existingPlayer && activePlayers.length >= COOP_MAX_PLAYERS) {
      const label = roomMode === 'adventure' ? 'Adventure' : roomMode === 'lab' ? 'Summit Peak' : 'Starfall Summit';
      return this.rejectSocket(client, server, 'ROOM_FULL', `This ${label} Co-Op room is already full (max ${COOP_MAX_PLAYERS} players).`, 4001, 'ROOM_FULL');
    }

    for (const stale of this.ctx.getWebSockets(playerId)) {
      try { stale.close(4000, 'replaced_by_reconnect'); } catch { /* ignore */ }
    }

    let sessionToken: string;
    let presenceEvent: 'joined' | 'reconnected';
    if (existingPlayer) {
      sessionToken = existingPlayer.session_token;
      const canSwap = this.canSwapIdentity(roomRow, existingPlayer);
      const nextName = url.searchParams.has('name') && name && (canSwap || name !== 'Climber') ? name : existingPlayer.name;
      const nextFighter = canSwap && url.searchParams.has('fighter') && parsedQueryFighter
        ? parsedQueryFighter : (existingPlayer.fighter as CoopFighterName);
      this.sql.exec(`UPDATE players SET name = ?, fighter = ?, connected = 1, last_seen_at = ? WHERE player_id = ?`, nextName, nextFighter, now, playerId);
      presenceEvent = 'reconnected';
    } else {
      const role: CoopRole = activePlayers.some(p => p.role === 'host') ? 'guest' : 'host';
      const joinedOrder = activePlayers.reduce((max, p) => Math.max(max, p.joined_order), 0) + 1;
      sessionToken = generateId('tok');
      const liveFight = roomMode === 'adventure' && roomRow.phase === 'fight' ? safeJsonParse<CoopFightSnapshot | null>(roomRow.fight_json, null) : null;
      const spectatingFight = liveFight && liveFight.outcome === 'active' ? 1 : 0;
      const taken = new Set(activePlayers.map(p => p.fighter));
      const initialFighter: CoopFighterName =
        !url.searchParams.has('fighter') && role === 'guest'
          ? (DEFAULT_GUEST_FIGHTERS.find(f => !taken.has(f)) ?? 'Sly Fox')
          : requestedFighter;
      this.sql.exec(
        `INSERT INTO players (
          player_id, role, name, fighter, session_token, ready, connected, last_seen_at,
          hearts, max_hearts, combo, caged, rescue_progress, rescue_needed,
          voted_node_id, phase_ready, spectating_fight, joined_order, build_json
        ) VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?, ?, 0, 0, 0, ?, NULL, 0, ?, ?, NULL)`,
        playerId, role, name, initialFighter, sessionToken, now,
        COOP_DEFAULT_MAX_HEARTS, COOP_DEFAULT_MAX_HEARTS, COOP_CAGE_RESCUE_SETS, spectatingFight, joinedOrder,
      );
      presenceEvent = 'joined';
    }

    this.ctx.acceptWebSocket(server, [playerId]);
    server.serializeAttachment({ playerId, sessionToken, code: roomRow.code } satisfies SocketAttachment);
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    await this.scheduleIdleCleanup(now);
    this.sendToSocket(server, { type: 'SNAPSHOT', snapshot, yourPlayerId: playerId, sessionToken });
    this.broadcastPresence(snapshot.players.find(p => p.playerId === playerId)!, presenceEvent, snapshot.players, seq);
    return new Response(null, { status: 101, webSocket: client });
  }

  // -------------------------------------------------------------------------
  // WebSocket Hibernation & Alarm Handlers
  // -------------------------------------------------------------------------

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const rawText = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (rawText === 'ping') { try { ws.send('pong'); } catch { /* ignore */ } return; }
    const identity = this.getSocketIdentity(ws);
    if (!identity) { this.sendError(ws, 'INVALID_MESSAGE', 'Your co-op session expired. Please rejoin the party.'); return; }
    const parsed = parseClientMessage(rawText);
    if (!parsed) { this.sendError(ws, 'INVALID_MESSAGE', 'Couldn’t sync that action with your party. Please try again.'); return; }

    const now = Date.now();
    this.sql.exec(`UPDATE players SET last_seen_at = ?, connected = 1 WHERE player_id = ?`, now, identity.playerId);
    await this.scheduleIdleCleanup(now);
    try {
      this.handleMessage(ws, identity, parsed, now);
    } catch (err) {
      console.error('[CoopRoom] handleMessage error:', err);
      this.sendError(ws, 'INTERNAL_ERROR', 'Something hiccuped in the party room. Please try again.');
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> { await this.handleSocketGone(ws, code, reason); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.handleSocketGone(ws); }

  private async handleSocketGone(ws: WebSocket, code?: number, reason?: string): Promise<void> {
    const identity = this.getSocketIdentity(ws);
    if (!identity) return;
    if (this.ctx.getWebSockets(identity.playerId).some(c => c !== ws)) return;

    const now = Date.now();
    const existing = this.getPlayerRow(identity.playerId);
    const room = this.getRoomRow();
    if (!existing || !room) return;

    if ((room.phase === 'lobby' || this.getRoomMode(room) === 'adventure') && code === 1000 && reason === 'client_disconnect') {
      this.removeLobbyPlayer(ws, room, existing, now);
      await this.scheduleIdleCleanup(now);
      return;
    }

    this.sql.exec(`UPDATE players SET connected = 0, last_seen_at = ? WHERE player_id = ?`, now, identity.playerId);
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updatedPlayer = snapshot.players.find(p => p.playerId === identity.playerId);
    if (updatedPlayer) this.broadcastPresence(updatedPlayer, 'disconnected', snapshot.players, seq, ws);
    if (room.phase === 'fight') this.checkActiveFightDefeatAfterRosterChange(room, now, { respectReconnectGrace: true });
    await this.scheduleIdleCleanup(now);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    this.refreshRoomState(now);
    const activeSockets = this.ctx.getWebSockets().filter(ws => !(this.ctx.getTags?.(ws)?.includes('rejected') ?? false));
    if (activeSockets.length > 0) {
      await this.scheduleIdleCleanup(now);
      return;
    }
    this.sql.exec(`DELETE FROM players;`);
    this.sql.exec(`DELETE FROM banned_identities;`);
    this.sql.exec(`DELETE FROM room_state;`);
    await this.ctx.storage.deleteAlarm();
  }

  // -------------------------------------------------------------------------
  // Message Dispatch
  // -------------------------------------------------------------------------

  private handleMessage(ws: WebSocket, identity: SocketAttachment, msg: CoopClientMessage, now: number): void {
    const room = this.getRoomRow();
    const sender = this.getPlayerRow(identity.playerId);
    if (!room || !sender) { this.sendError(ws, 'ROOM_NOT_FOUND', 'This party room has closed. Create a new room to keep playing.'); return; }
    if (identity.sessionToken !== sender.session_token) {
      this.sendError(ws, 'INVALID_MESSAGE', 'Your co-op session token is no longer valid. Please rejoin.');
      return;
    }

    switch (msg.type) {
      case 'JOIN': return this.onJoin(ws, room, sender, msg, now);
      case 'UPDATE_LOBBY': return this.onUpdateLobby(ws, room, sender, msg, now);
      case 'START_CLIMB': return this.onStartClimb(ws, room, sender, msg, now);
      case 'VOTE_NODE': return this.onVoteNode(ws, room, sender, msg, now);
      case 'PHASE_READY': return this.onPhaseReady(ws, room, sender, msg, now);
      case 'CANCEL_PREVIEW':
        this.sendError(ws, 'INVALID_PHASE', room.phase === 'preview' ? 'The party is already preparing for this battle.' : 'Battle prep has already moved on.');
        return this.sendCurrentSnapshot(ws);
      case 'START_FIGHT': return this.onStartFight(ws, room, sender, msg, now);
      case 'DEAL_DAMAGE': return this.onDealDamage(ws, room, sender, msg, now);
      case 'PARRY_REPORT': return this.onParryReport(ws, room, sender, msg, now);
      case 'BOARD_COUNTER_STATUS': return this.onBoardCounterStatus(ws, room, sender, msg, now);
      case 'SYNERGY_DELTA': return this.onSynergyDelta(ws, room, sender, msg, now);
      case 'PLAYER_HEART_UPDATE': return this.onPlayerHeartUpdate(room, sender, msg, now);
      case 'FIGHT_TIMEOUT': return this.onFightTimeout(ws, room, now);
      case 'TIME_DELTA': return this.onTimeDelta(ws, room, sender, msg, now);
      case 'SYNC_PLAYER_STATE': return this.onSyncPlayerState(room, sender, msg, now);
      case 'SUBMIT_FIGHT_BREAKDOWN': return this.onSubmitFightBreakdown(room, sender, msg, now);
      case 'SEND_GIFT': return this.onSendGift(ws, room, sender, msg, now);
      case 'EMOTE': {
        // Broadcast preset emote ID and preset cheer phrases only — never arbitrary client-supplied free text
        // (preserve internal `pbt_f_<n>` fence tokens used exclusively by the Miniflare test harness).
        const PRESET_CHEERS = new Set(['Go, go, go!', 'You can do it!', 'Almost there!', 'Nice Set!']);
        const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
        const safeText = PRESET_CHEERS.has(rawText) || /^pbt_f_\d+$/.test(rawText) ? rawText : undefined;
        return this.broadcast({ type: 'EMOTE_RECEIVED', fromPlayerId: sender.player_id, emote: msg.emote, ...(safeText ? { text: safeText } : {}), sentAt: now, seq: this.bumpRoomSeq(now) });
      }
      case 'SET_PHASE': return this.onSetPhase(ws, room, sender, msg, now);
      case 'REQUEST_SNAPSHOT':
        this.refreshRoomState(now);
        return this.sendSnapshotTo(ws, this.getPlayerRow(sender.player_id) ?? sender);
      case 'SELECT_ADVENTURE_LEVEL': return this.onSelectAdventureLevel(ws, room, sender, msg, now);
      case 'PLAYER_MOVES_EXHAUSTED': return this.onPlayerMovesExhausted(ws, room, sender, now);
      case 'RETURN_TO_ADVENTURE_MAP': return this.onReturnToAdventureMap(ws, room, sender, now);
      case 'LEAVE_FIGHT': return this.onLeaveFight(ws, room, sender, now);
      case 'KICK_PLAYER': return this.onKickPlayer(ws, room, sender, msg, now);
      case 'LEAVE_LOBBY':
        return this.removeLobbyPlayer(ws, room, sender, now);
    }
  }

  private removeLobbyPlayer(ws: WebSocket | undefined, room: RoomStateRow, player: PlayerRow, now: number): void {
    const playersBefore = this.getPlayerRows();
    if (room.phase === 'fight') {
      this.rescaleActiveFightAfterRemoval(room, player, playersBefore, now);
    }
    this.sql.exec(`DELETE FROM players WHERE player_id = ?`, player.player_id);
    const promotedHostId = player.role === 'host' ? this.promoteHostIfNeeded(this.getPlayerRows(), true) : null;
    this.broadcastDepartures([player], promotedHostId, now, true, ws);
    const fresh = this.getRoomRow();
    if (!fresh) return;
    if (fresh.phase === 'fight') this.checkActiveFightDefeatAfterRosterChange(fresh, now);
    else this.advanceSummitBarrierIfReady(fresh, now);
  }

  private onKickPlayer(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'KICK_PLAYER'>, now: number): void {
    const players = this.getPlayerRows();
    if (!this.isEffectiveLeader(sender, players)) {
      return this.sendError(ws, 'NOT_HOST', 'Only the host can remove players from the party.');
    }
    if (msg.targetPlayerId === sender.player_id) {
      return this.sendError(ws, 'INVALID_MESSAGE', 'You cannot remove yourself. Use Leave Party instead.');
    }
    const target = players.find(p => p.player_id === msg.targetPlayerId);
    if (!target) {
      this.sendError(ws, 'INVALID_MESSAGE', 'That teammate is no longer in the party.');
      return this.sendCurrentSnapshot(ws);
    }

    if (room.phase === 'fight') {
      this.rescaleActiveFightAfterRemoval(room, target, players, now);
    }
    // Ban the kicked player's ID and session token for the life of this room so they cannot immediately rejoin.
    this.sql.exec(`INSERT OR REPLACE INTO banned_identities (key, banned_at) VALUES (?, ?)`, `pid:${target.player_id}`, now);
    if (target.session_token) {
      this.sql.exec(`INSERT OR REPLACE INTO banned_identities (key, banned_at) VALUES (?, ?)`, `tok:${target.session_token}`, now);
    }
    // Delete the player row BEFORE closing sockets so webSocketClose sees the player is already gone.
    this.sql.exec(`DELETE FROM players WHERE player_id = ?`, target.player_id);

    for (const targetWs of this.ctx.getWebSockets(target.player_id)) {
      this.sendToSocket(targetWs, {
        type: 'ERROR',
        code: 'KICKED_BY_HOST',
        message: 'You were removed from the party by the host.',
      });
      try { targetWs.close(4004, 'KICKED_BY_HOST'); } catch { /* ignore */ }
    }

    const promotedHostId = target.role === 'host' ? this.promoteHostIfNeeded(this.getPlayerRows(), true) : null;
    this.broadcastDepartures([target], promotedHostId, now, true);
    const fresh = this.getRoomRow();
    if (!fresh) return;
    if (fresh.phase === 'fight') this.checkActiveFightDefeatAfterRosterChange(fresh, now);
    else this.advanceSummitBarrierIfReady(fresh, now);
  }

  /**
   * After a teammate leaves or is kicked during a Summit ready-barrier phase
   * (`preview`, `reward`, `shop`, `campfire`, `event`, `treasure`, `act_clear`),
   * immediately advance if every remaining player is already `phase_ready` so
   * nobody gets soft-locked on a disabled "Waiting for..." button.
   */
  private advanceSummitBarrierIfReady(room: RoomStateRow, now: number): void {
    const roomMode = this.getRoomMode(room);
    if (roomMode !== 'summit' && roomMode !== 'lab') return;
    const currentPhase = room.phase as CoopPhase;
    if (!BARRIER_PHASES.has(currentPhase)) return;
    const remaining = this.getPlayerRows();
    if (remaining.length === 0 || !remaining.every(p => p.phase_ready === 1)) return;
    let toPhase: CoopPhase = roomMode === 'lab' && currentPhase === 'shop' ? 'fight' : defaultNextPhaseAfterBarrier(currentPhase);
    let nextAct = room.act;
    if (roomMode === 'summit' && currentPhase === 'reward' && toPhase === 'map' && isSummitBossNodeId(room.current_node_id)) {
      if (room.act === 1) toPhase = 'victory';
      else nextAct = room.act + 1;
    }
    const nextNodeId = roomMode === 'lab' && toPhase === 'fight'
      ? `lab-f${room.floor}`
      : nextAct > room.act ? null : room.current_node_id;
    this.sql.exec(
      `UPDATE room_state SET phase = ?, act = ?, floor = ?, current_node_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
      toPhase, nextAct, room.floor, nextNodeId,
      toPhase === 'victory' || toPhase === 'defeat' ? room.fight_json : null, now,
    );
    this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, spectating_fight = 0`);
    this.finishPhaseAdvance(currentPhase, toPhase, now);
  }

  private rescaleActiveFightAfterRemoval(room: RoomStateRow, removed: PlayerRow, playersBefore: PlayerRow[], now: number): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (!fight || fight.outcome !== 'active') return;
    const roomMode = this.getRoomMode(room);
    const participantsBefore = this.getActiveFightParticipants(roomMode, fight, playersBefore);
    const wasParticipant = participantsBefore.some(p => p.player_id === removed.player_id);

    // Strip removed player from fight tracking maps so dead entries never linger.
    if (fight.activeFighterIds) {
      fight.activeFighterIds = fight.activeFighterIds.filter(id => id !== removed.player_id);
    }
    if (fight.boardHasCounter && Object.prototype.hasOwnProperty.call(fight.boardHasCounter, removed.player_id)) {
      const nextBoard = { ...fight.boardHasCounter };
      delete nextBoard[removed.player_id];
      fight.boardHasCounter = nextBoard;
    }
    if (fight.parryByPlayer && Object.prototype.hasOwnProperty.call(fight.parryByPlayer, removed.player_id)) {
      const nextParry = { ...fight.parryByPlayer };
      delete nextParry[removed.player_id];
      fight.parryByPlayer = nextParry;
    }
    if (fight.movesExhaustedByPlayer && Object.prototype.hasOwnProperty.call(fight.movesExhaustedByPlayer, removed.player_id)) {
      const nextExhausted = { ...fight.movesExhaustedByPlayer };
      delete nextExhausted[removed.player_id];
      fight.movesExhaustedByPlayer = nextExhausted;
    }

    const prevCount = participantsBefore.length;
    const nextCount = wasParticipant ? prevCount - 1 : prevCount;
    if (wasParticipant && prevCount > 1 && nextCount >= 1) {
      const ratio = nextCount / prevCount;
      const nextMaxHp = Math.max(1, Math.round(fight.bossMaxHp * ratio));
      const nextHp = fight.bossHp === 0 ? 0 : Math.max(1, Math.min(nextMaxHp, Math.round(fight.bossHp * ratio)));
      fight.bossMaxHp = nextMaxHp;
      fight.bossHp = nextHp;
      if (Array.isArray(fight.waveMaxHps) && fight.waveMaxHps.length > 0) {
        fight.waveMaxHps = fight.waveMaxHps.map((hp, idx) =>
          idx === fight.waveIndex ? nextMaxHp : idx > fight.waveIndex ? Math.max(1, Math.round(hp * ratio)) : hp,
        );
      }
    }
    this.saveFight(fight, now);
  }

  private onJoin(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'JOIN'>, now: number): void {
    if (msg.mode && room.phase === 'lobby' && sender.role === 'host' && this.getPlayerRows().length <= 1 && room.mode !== msg.mode) {
      this.sql.exec(`UPDATE room_state SET mode = ?, updated_at = ? WHERE id = 1`, msg.mode, now);
      room = this.getRoomRow() ?? room;
    }
    const canSwap = this.canSwapIdentity(room, sender);
    const nextName = msg.name && (canSwap || msg.name !== 'Climber') ? safeDisplayNameForViewer(msg.name) : sender.name;
    const nextFighter = canSwap ? (msg.fighter ?? (sender.fighter as CoopFighterName)) : (sender.fighter as CoopFighterName);
    const nextWardrobeJson = msg.wardrobe ? JSON.stringify(msg.wardrobe) : sender.wardrobe_json;
    this.sql.exec(
      `UPDATE players SET name = ?, fighter = ?, connected = 1, last_seen_at = ?, wardrobe_json = ? WHERE player_id = ?`,
      nextName, nextFighter, now, nextWardrobeJson, sender.player_id,
    );
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.sendToSocket(ws, { type: 'SNAPSHOT', snapshot, yourPlayerId: sender.player_id, sessionToken: sender.session_token });
    this.broadcastPresence(snapshot.players.find(p => p.playerId === sender.player_id)!, 'updated', snapshot.players, seq);
    if (room.phase === 'fight') {
      const fresh = this.getRoomRow();
      if (fresh) this.checkActiveFightDefeatAfterRosterChange(fresh, now, { respectReconnectGrace: true });
    }
  }

  private onUpdateLobby(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'UPDATE_LOBBY'>, now: number): void {
    const mode = this.getRoomMode(room);
    if ((mode === 'summit' || mode === 'lab') && room.phase !== 'lobby') {
      return this.sendError(ws, 'INVALID_PHASE', 'Party settings can only be changed before the climb begins.');
    }
    if (mode === 'adventure' && room.phase === 'fight' && sender.spectating_fight === 0) {
      return this.sendError(ws, 'INVALID_PHASE', 'Finish this battle before changing party settings.');
    }
    this.sql.exec(
      `UPDATE players SET fighter = ?, name = ?, ready = ?, last_seen_at = ?, wardrobe_json = ? WHERE player_id = ?`,
      msg.fighter ?? sender.fighter, msg.name ? safeDisplayNameForViewer(msg.name) : sender.name,
      typeof msg.ready === 'boolean' ? (msg.ready ? 1 : 0) : sender.ready,
      now, msg.wardrobe ? JSON.stringify(msg.wardrobe) : sender.wardrobe_json, sender.player_id,
    );
    if (sender.role === 'host') {
      this.sql.exec(
        `UPDATE room_state SET ascension = ?, seed = ?, theme_packs = ?, updated_at = ? WHERE id = 1`,
        typeof msg.ascension === 'number' ? msg.ascension : room.ascension,
        typeof msg.seed === 'number' ? msg.seed : room.seed,
        Array.isArray(msg.themePacks) ? JSON.stringify(msg.themePacks) : room.theme_packs, now,
      );
    }
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcastPresence(snapshot.players.find(p => p.playerId === sender.player_id)!, 'updated', snapshot.players, seq);
    this.broadcastSnapshots(snapshot);
  }

  private onStartClimb(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'START_CLIMB'>, now: number): void {
    if (room.phase !== 'lobby') {
      const isFreshLeaderDoubleTap =
        (room.phase === 'fight' || room.phase === 'map') &&
        room.floor === 1 &&
        now - room.updated_at <= 10_000 &&
        this.isEffectiveLeader(sender, this.getPlayerRows());
      if (isFreshLeaderDoubleTap) return this.sendSnapshotTo(ws, sender);
      return this.sendError(ws, 'INVALID_PHASE', 'This climb has already started.');
    }
    if (sender.role !== 'host') return this.sendError(ws, 'NOT_HOST', 'Only the host can start the climb.');
    const players = this.getPlayerRows();
    // Auto-ready the host when tapping Start so they are never silently blocked by forgetting to tap Ready.
    if (sender.ready !== 1) {
      this.sql.exec(`UPDATE players SET ready = 1, last_seen_at = ? WHERE player_id = ?`, now, sender.player_id);
    }
    const otherPlayers = players.filter(p => p.player_id !== sender.player_id);
    if (players.length === 0 || otherPlayers.some(p => p.ready !== 1)) {
      return this.sendError(ws, 'NOT_READY', 'Waiting for all teammates to ready up before starting.');
    }
    const isLab = this.getRoomMode(room) === 'lab';
    const targetPhase: CoopPhase = isLab ? 'fight' : 'map';
    const initialNodeId: string | null = isLab ? 'lab-f1' : null;
    this.sql.exec(
      `UPDATE room_state SET phase = ?, seed = ?, ascension = ?, theme_packs = ?, act = 1, floor = 1,
         current_node_id = ?, fight_json = NULL, node_challenges_json = '{}', stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
      targetPhase,
      typeof msg.seed === 'number' ? msg.seed : room.seed,
      typeof msg.ascension === 'number' ? msg.ascension : room.ascension,
      Array.isArray(msg.themePacks) ? JSON.stringify(msg.themePacks) : room.theme_packs,
      initialNodeId,
      now,
    );
    this.sql.exec(`UPDATE players SET voted_node_id = NULL, phase_ready = 0, spectating_fight = 0, caged = 0, rescue_progress = 0, combo = 0, hearts = max_hearts, build_json = NULL`);
    this.finishPhaseAdvance('lobby', targetPhase, now);
  }

  private onVoteNode(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'VOTE_NODE'>, now: number): void {
    if (room.phase !== 'map') return this.sendError(ws, 'INVALID_PHASE', 'Map voting is only open while on the map.');
    if (msg.nextPhase !== undefined && !ALLOWED_MAP_NODE_NEXT_PHASES.has(msg.nextPhase)) {
      return this.sendError(ws, 'INVALID_PHASE', 'That map stop cannot be entered right now.');
    }
    this.sql.exec(`UPDATE players SET voted_node_id = ?, last_seen_at = ? WHERE player_id = ?`, msg.nodeId, now, sender.player_id);

    const players = this.getPlayerRows();
    const connected = players.filter(p => p.connected === 1);
    const unanimous = msg.nodeId !== null && players.length > 0 && players.every(p => p.voted_node_id === msg.nodeId);
    const leaderConfirmed = Boolean(
      msg.confirm && msg.nodeId !== null && (
        sender.role === 'host' ||
        (players.some(p => p.connected === 0) && this.isEffectiveLeader(sender, players) && connected.length > 0 && connected.every(p => p.voted_node_id === msg.nodeId))
      ),
    );
    if (unanimous || leaderConfirmed) {
      const selectedNodeId = msg.nodeId!;
      const nextPhase: CoopPhase = msg.nextPhase ?? mapNodeKindToPhase(msg.nodeKind);
      this.sql.exec(`UPDATE room_state SET current_node_id = ?, phase = ?, fight_json = NULL, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, selectedNodeId, nextPhase, now);
      this.sql.exec(`UPDATE players SET voted_node_id = NULL, phase_ready = 0`);
      const seq = this.bumpRoomSeq(now);
      const snapshot = this.loadSnapshotOrThrow();
      this.broadcast({ type: 'NODE_SELECTED', nodeId: selectedNodeId, nextPhase, seq });
      this.broadcastSnapshots(snapshot);
      return;
    }
    this.broadcast({ type: 'VOTE_UPDATED', mapVotes: this.buildMapVotes(players), seq: this.bumpRoomSeq(now) });
  }

  private onPhaseReady(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'PHASE_READY'>, now: number): void {
    const roomMode = this.getRoomMode(room);
    let currentPhase = room.phase as CoopPhase;
    // Self-heal fight->reward (or fight->shop/victory in lab) race if fight already ended in victory / final wave 0 HP
    if (currentPhase === 'fight') {
      const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
      if (fight && (fight.outcome === 'victory' || (fight.bossHp <= 0 && fight.waveIndex + 1 >= fight.totalWaves))) {
        fight.bossHp = 0;
        fight.outcome = 'victory';
        fight.endedAt = fight.endedAt ?? now;
        const fightJson = JSON.stringify(fight);
        if (roomMode === 'lab') {
          const isPeakBoss = room.floor === 6;
          const healedPhase: CoopPhase = isPeakBoss ? 'victory' : 'shop';
          const healedFloor = isPeakBoss ? room.floor : room.floor + 1;
          this.sql.exec(
            `UPDATE room_state SET phase = ?, floor = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
            healedPhase, healedFloor, fightJson, now,
          );
          room = { ...room, phase: healedPhase, floor: healedFloor, fight_json: fightJson };
          this.revivePlayers(true);
          this.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
          currentPhase = healedPhase;
        } else {
          this.sql.exec(`UPDATE room_state SET phase = 'reward', fight_json = ?, updated_at = ? WHERE id = 1`, fightJson, now);
          room = { ...room, phase: 'reward', fight_json: fightJson };
          this.revivePlayers(true);
          this.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
          currentPhase = 'reward';
        }
      }
    }
    if (!BARRIER_PHASES.has(currentPhase)) {
      if (currentPhase === 'map' || currentPhase === 'victory' || currentPhase === 'defeat') return this.sendSnapshotTo(ws, sender);
      return this.sendError(ws, 'INVALID_PHASE', 'Your party is already moving to the next step.');
    }
    const allowedNext = (ALLOWED_BARRIER_NEXT_PHASES[currentPhase] ?? []).filter(next =>
      currentPhase === 'shop' ? (roomMode === 'lab' ? next === 'fight' : next === 'map') : true,
    );
    if (msg.nextPhase !== undefined && !allowedNext.includes(msg.nextPhase)) return this.sendSnapshotTo(ws, sender);

    this.sql.exec(`UPDATE players SET phase_ready = ?, last_seen_at = ? WHERE player_id = ?`, msg.ready ? 1 : 0, now, sender.player_id);
    const players = this.getPlayerRows();
    const connected = players.filter(p => p.connected === 1);
    const allReady = players.length > 0 && players.every(p => p.phase_ready === 1);
    const leaderForced = Boolean(
      msg.force && players.some(p => p.connected === 0) && this.isEffectiveLeader(sender, players) &&
      connected.length > 0 && connected.every(p => p.phase_ready === 1),
    );
    if (allReady || leaderForced) {
      let toPhase: CoopPhase = msg.nextPhase ?? (roomMode === 'lab' && currentPhase === 'shop' ? 'fight' : defaultNextPhaseAfterBarrier(currentPhase));
      if (!allowedNext.includes(toPhase)) return this.sendSnapshotTo(ws, sender);
      let nextAct = typeof msg.act === 'number' ? msg.act : room.act;
      const nextFloor = typeof msg.floor === 'number' ? msg.floor : room.floor;
      if (roomMode === 'summit' && currentPhase === 'reward' && toPhase === 'map' && nextAct <= room.act && isSummitBossNodeId(room.current_node_id)) {
        if (room.act === 1) toPhase = 'victory';
        else nextAct = room.act + 1;
      }
      const nextNodeId = roomMode === 'lab' && toPhase === 'fight'
        ? `lab-f${nextFloor}`
        : nextAct > room.act ? null : room.current_node_id;
      this.sql.exec(
        `UPDATE room_state SET phase = ?, act = ?, floor = ?, current_node_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
        toPhase, nextAct, nextFloor, nextNodeId,
        toPhase === 'victory' || toPhase === 'defeat' ? room.fight_json : null, now,
      );
      this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, spectating_fight = 0`);
      return this.finishPhaseAdvance(currentPhase, toPhase, now);
    }
    this.broadcast({ type: 'PHASE_READY_UPDATED', phase: currentPhase, phaseReady: this.buildPhaseReady(players), seq: this.bumpRoomSeq(now) });
  }

  private onSelectAdventureLevel(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'SELECT_ADVENTURE_LEVEL'>, now: number): void {
    const refreshed = this.requireAdventureLeader(
      ws, room, sender, 'Picking a stage is only available in Adventure Co-Op.', 'Only the host can pick the next stage.', now,
    );
    if (!refreshed) return;
    const activeFight = safeJsonParse<CoopFightSnapshot | null>(refreshed.fight_json, null);
    if (refreshed.phase === 'fight' && activeFight?.outcome === 'active') {
      return this.sendError(ws, 'INVALID_PHASE', 'Finish the current battle before picking another stage.');
    }
    const nextPhase: CoopPhase = msg.openPreview === false ? 'map' : 'preview';
    this.sql.exec(`UPDATE room_state SET adventure_level_id = ?, current_node_id = ?, phase = ?, fight_json = NULL, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, msg.levelId, msg.levelId, nextPhase, now);
    this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, spectating_fight = 0, caged = 0, rescue_progress = 0, hearts = CASE WHEN hearts <= 0 THEN max_hearts ELSE hearts END`);
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: msg.levelId, phase: nextPhase, seq });
    this.broadcast({ type: 'PHASE_READY_UPDATED', phase: nextPhase, phaseReady: snapshot.phaseReady, seq });
    this.broadcastSnapshots(snapshot);
  }

  private onReturnToAdventureMap(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, now: number): void {
    const refreshed = this.requireAdventureLeader(
      ws, room, sender, 'Returning to the map is only available in Adventure Co-Op.', 'Only the host can return the party to the map.', now,
    );
    if (!refreshed) return;
    this.sql.exec(`UPDATE room_state SET phase = 'map', fight_json = NULL, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, now);
    this.sql.exec(`UPDATE players SET spectating_fight = 0, caged = 0, rescue_progress = 0, phase_ready = 0, voted_node_id = NULL, combo = 0, hearts = CASE WHEN hearts <= 0 THEN max_hearts ELSE hearts END`);
    this.finishPhaseAdvance(refreshed.phase as CoopPhase, 'map', now);
  }

  private onLeaveFight(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, now: number): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (this.getRoomMode(room) !== 'adventure' || room.phase !== 'fight' || !fight || fight.outcome !== 'active') {
      return this.sendSnapshotTo(ws, sender);
    }
    const playersBefore = this.getPlayerRows();
    if (this.isNonParticipant(fight, sender)) return this.sendSnapshotTo(ws, sender);

    this.rescaleActiveFightAfterRemoval(room, sender, playersBefore, now);
    this.sql.exec(`UPDATE players SET spectating_fight = 1, caged = 0, combo = 0, last_seen_at = ? WHERE player_id = ?`, now, sender.player_id);
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    const updated = snapshot.players.find(p => p.playerId === sender.player_id);
    if (updated) this.broadcastPresence(updated, 'updated', snapshot.players, seq);
    this.broadcastSnapshots(snapshot);

    const fresh = this.getRoomRow();
    if (fresh?.phase === 'fight') {
      this.checkActiveFightDefeatAfterRosterChange(fresh, now, { respectReconnectGrace: true });
    }
  }

  private onPlayerMovesExhausted(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight || this.isNonParticipant(fight, sender)) return;

    fight.movesExhaustedByPlayer = { ...(fight.movesExhaustedByPlayer ?? {}), [sender.player_id]: true };
    const defeatEval = this.evaluateActiveFightDefeat(this.getRoomMode(room), fight, this.getPlayerRows(), now, true);
    if (defeatEval.defeated) {
      this.applyFightDefeat(fight, defeatEval.reason, now);
      const seq = this.bumpRoomSeq(now);
      const snapshot = this.loadSnapshotOrThrow();
      this.broadcast({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: sender.player_id, movesExhaustedByPlayer: fight.movesExhaustedByPlayer, seq });
      return this.broadcastFightEnded('defeat', defeatEval.reason, fight, 'defeat', seq, snapshot);
    }
    this.saveFight(fight, now);
    this.broadcast({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: sender.player_id, movesExhaustedByPlayer: fight.movesExhaustedByPlayer, seq: this.bumpRoomSeq(now) });
    if (defeatEval.nextGraceExpiryAt !== undefined) void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);
  }

  private onStartFight(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'START_FIGHT'>, now: number): void {
    const roomMode = this.getRoomMode(room);
    if (roomMode === 'adventure') {
      this.reapExpiredAdventurePlayers(now);
      room = this.getRoomRow() ?? room;
    }
    const existingFight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);

    // Idempotent guard: keep already-running fight intact (preserving bounded Hourglass timer reconciliation)
    if (room.phase === 'fight' && existingFight?.outcome === 'active' && existingFight.nodeId === msg.nodeId) {
      const baseTimerSec = existingFight.initialTimerSec ?? existingFight.timerSec;
      const maxAllowedTimerSec = Math.min(COOP_MAX_FIGHT_TIMER_SEC, baseTimerSec + MAX_START_FIGHT_TIMER_TOPUP_SEC);
      if (
        existingFight.timerSec > 0 &&
        sender.caged === 0 &&
        !this.isNonParticipant(existingFight, sender) &&
        !existingFight.movesExhaustedByPlayer?.[sender.player_id] &&
        typeof msg.timerSec === 'number' &&
        msg.timerSec > existingFight.timerSec
      ) {
        const cappedTargetSec = Math.min(msg.timerSec, maxAllowedTimerSec);
        const bonusSec = Math.max(0, cappedTargetSec - existingFight.timerSec);
        if (bonusSec > 0) {
          existingFight.initialTimerSec = baseTimerSec;
          existingFight.timerSec = cappedTargetSec;
          existingFight.timerRemainingMs = Math.min(COOP_MAX_FIGHT_TIMER_MS, this.computeLiveFightTimerMs(existingFight, now) + bonusSec * 1000);
          existingFight.timerUpdatedAt = now;
          existingFight.serverNow = now;
          existingFight.chronoEpochMs = computeCoopChronoState(existingFight.startedAt, now).epochMs;
          this.saveFight(existingFight, now);
          this.broadcast({
            type: 'TIME_SYNC', timerRemainingMs: existingFight.timerRemainingMs, timerSec: existingFight.timerSec,
            serverNow: now, fightStartedAt: existingFight.startedAt, chronoEpochMs: existingFight.chronoEpochMs,
            deltaSec: bonusSec, seq: this.bumpRoomSeq(now),
          });
        }
      }
      return this.sendCurrentSnapshot(ws);
    }

    const allPlayers = this.getPlayerRows();
    const currentSender = this.getPlayerRow(sender.player_id) ?? sender;
    const isLeader = this.isEffectiveLeader(currentSender, allPlayers);

    if (roomMode === 'summit') {
      if ((existingFight?.nodeId === msg.nodeId && existingFight.outcome !== 'active') ||
          ((room.phase === 'reward' || room.phase === 'defeat' || room.phase === 'victory') && room.current_node_id === msg.nodeId)) {
        return this.sendCurrentSnapshot(ws);
      }
      if (!isLeader) {
        return this.sendError(ws, 'NOT_HOST', 'Only the host can start the battle.');
      }
      if ((room.phase !== 'preview' && room.phase !== 'fight') || (room.current_node_id !== null && msg.nodeId !== room.current_node_id)) {
        return this.sendError(
          ws, 'INVALID_PHASE',
          room.phase !== 'preview' && room.phase !== 'fight'
            ? 'Wait for your party to finish this step before starting a battle.'
            : 'Your party is on a different map stop — syncing your view.',
        );
      }
    } else if (roomMode === 'lab') {
      if (msg.fightId && existingFight?.fightId === msg.fightId && existingFight.outcome !== 'active') {
        return this.sendSnapshotTo(ws, currentSender);
      }
      if (!isLeader) {
        return this.sendError(ws, 'NOT_HOST', 'Only the host can start the battle.');
      }
      if (!ALLOWED_LAB_START_PHASES.has(room.phase)) {
        return this.sendError(ws, 'INVALID_PHASE', 'Wait for your party to get ready before starting this battle.');
      }
    } else {
      if ((msg.fightId && existingFight?.fightId === msg.fightId && existingFight.outcome !== 'active') ||
          ((room.phase === 'reward' || room.phase === 'defeat' || room.phase === 'victory') && !isLeader)) {
        return this.sendSnapshotTo(ws, currentSender);
      }
      if (!isLeader) {
        return this.sendError(ws, 'NOT_HOST', 'Only the host can start the battle.');
      }
      if (!ALLOWED_ADVENTURE_START_PHASES.has(room.phase)) {
        return this.sendError(ws, 'INVALID_PHASE', 'Wait for your party to get ready before starting this battle.');
      }
    }

    const cooldownMs = msg.parryCooldownMs ?? 8000;
    const totalWaves = Math.max(msg.totalWaves ?? 1, msg.waveMaxHps?.length ?? 1);
    const initialBossMaxHp = msg.waveMaxHps?.length ? msg.waveMaxHps[0] : msg.bossMaxHp;
    const hasInvalidWaveHp = Boolean(msg.waveMaxHps?.some(hp => !Number.isFinite(hp) || hp < COOP_MIN_BOSS_HP));
    if (!Number.isFinite(initialBossMaxHp) || initialBossMaxHp < COOP_MIN_BOSS_HP || hasInvalidWaveHp) {
      return this.sendError(ws, 'INVALID_MESSAGE', 'Invalid battle boss HP.');
    }
    const initialFoeName = msg.waveFoeNames?.length ? msg.waveFoeNames[0] : msg.foeName;
    const timerSec = typeof msg.timerSec === 'number' ? msg.timerSec : msg.moveLimit !== undefined ? 0 : 150;
    if (timerSec !== 0 && (timerSec < 10 || timerSec > COOP_MAX_FIGHT_TIMER_SEC)) {
      return this.sendError(ws, 'INVALID_MESSAGE', 'Invalid battle timer.');
    }
    const levelId = msg.levelId ?? (roomMode === 'adventure' ? (room.adventure_level_id ?? msg.nodeId) : undefined);

    const connected = allPlayers.filter(p => p.connected === 1);
    const activeFighterIds = roomMode === 'adventure' ? (connected.length > 0 ? connected : allPlayers).map(p => p.player_id) : undefined;

    const fight: CoopFightSnapshot = {
      fightId: msg.fightId ?? `fight_${msg.nodeId}_${now}`, nodeId: msg.nodeId, foeName: initialFoeName,
      bossHp: initialBossMaxHp, bossMaxHp: initialBossMaxHp, waveIndex: 0, totalWaves,
      ...(msg.waveMaxHps ? { waveMaxHps: msg.waveMaxHps } : {}),
      ...(msg.waveFoeNames ? { waveFoeNames: msg.waveFoeNames } : {}),
      ...(msg.moveLimit !== undefined ? { moveLimit: msg.moveLimit } : {}),
      ...(msg.moveLimit !== undefined || roomMode === 'adventure' ? { movesExhaustedByPlayer: {} } : {}),
      ...(levelId ? { levelId } : {}),
      ...(activeFighterIds ? { activeFighterIds } : {}),
      startedAt: now, timerSec, initialTimerSec: timerSec, timerRemainingMs: timerSec * 1000, timerUpdatedAt: now, serverNow: now, chronoEpochMs: 0,
      parryPhase: 'calm', parryMsLeft: cooldownMs, parryDurationMs: cooldownMs, parryStallsUsed: 0,
      parryByPlayer: {}, boardHasCounter: {}, fairnessStalled: false, synergy: createEmptySynergyCounters(),
      damageByPlayer: {}, damageTimeline: [{ tMs: 0, byPlayer: {} }], setsByPlayer: {},
      totalParries: 0, breakdownByPlayer: {}, outcome: 'active',
    };

    if (roomMode === 'adventure') {
      this.sql.exec(`UPDATE room_state SET phase = 'fight', current_node_id = ?, adventure_level_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, msg.nodeId, levelId ?? msg.nodeId, JSON.stringify(fight), now);
      const activeSet = new Set(activeFighterIds ?? []);
      for (const p of allPlayers) {
        this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, combo = 0, hearts = max_hearts, spectating_fight = ? WHERE player_id = ?`, activeSet.has(p.player_id) ? 0 : 1, p.player_id);
      }
    } else if (roomMode === 'lab') {
      const nextFloor = parseLabFloorFromNodeId(msg.nodeId) ?? room.floor;
      this.sql.exec(`UPDATE room_state SET phase = 'fight', floor = ?, current_node_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, nextFloor, msg.nodeId, JSON.stringify(fight), now);
      this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, combo = 0, spectating_fight = 0, hearts = CASE WHEN hearts <= 0 THEN 1 ELSE hearts END`);
    } else {
      this.sql.exec(`UPDATE room_state SET phase = 'fight', current_node_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`, msg.nodeId, JSON.stringify(fight), now);
      this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, combo = 0, spectating_fight = 0, hearts = CASE WHEN hearts <= 0 THEN 1 ELSE hearts END`);
    }

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({ type: 'FIGHT_STARTED', fight, seq });
    this.broadcastSnapshots(snapshot);
  }

  private onDealDamage(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'DEAL_DAMAGE'>, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight || sender.caged === 1 || this.isNonParticipant(fight, sender) || Boolean(fight.movesExhaustedByPlayer?.[sender.player_id])) return;
    if (typeof msg.waveIndex === 'number' && msg.waveIndex !== fight.waveIndex) {
      this.sendSnapshotTo(ws, sender);
      return;
    }

    const perFightHitCap = Math.min(COOP_MAX_SINGLE_HIT_DAMAGE, Math.max(fight.bossMaxHp * 5, 10_000));
    const amount = Math.min(perFightHitCap, Math.max(0, Math.round(msg.amount)));
    const prevWaveMaxHp = fight.bossMaxHp;
    fight.bossHp = Math.max(0, fight.bossHp - amount);
    fight.damageByPlayer[sender.player_id] = (fight.damageByPlayer[sender.player_id] ?? 0) + amount;
    fight.setsByPlayer[sender.player_id] = (fight.setsByPlayer[sender.player_id] ?? 0) + 1;
    if (amount > 0) {
      const tl = [...(fight.damageTimeline ?? [{ tMs: 0, byPlayer: {} }]), { tMs: Math.max(0, now - fight.startedAt), byPlayer: { ...fight.damageByPlayer } }];
      fight.damageTimeline = tl.length > 120
        ? [tl[0], ...tl.slice(1, -1).filter((_, i) => i % 2 === 0), tl[tl.length - 1]]
        : tl;
    }
    if (typeof msg.combo === 'number') {
      this.sql.exec(`UPDATE players SET combo = ?, last_seen_at = ? WHERE player_id = ?`, msg.combo, now, sender.player_id);
    }

    const baseDamageMsg = {
      type: 'BOSS_DAMAGED' as const, fromPlayerId: sender.player_id, amount,
      combo: msg.combo, isRainbow: msg.isRainbow, isPerfect: msg.isPerfect, label: msg.label,
    };

    // Multi-wave progression keeps movesExhaustedByPlayer intact across waves
    if (fight.bossHp === 0 && fight.waveIndex + 1 < fight.totalWaves) {
      fight.waveIndex += 1;
      fight.bossMaxHp = fight.waveMaxHps?.[fight.waveIndex] ?? fight.bossMaxHp;
      fight.bossHp = fight.bossMaxHp;
      fight.foeName = fight.waveFoeNames?.[fight.waveIndex] ?? fight.foeName;
      fight.parryPhase = 'calm';
      fight.parryByPlayer = {};
      fight.boardHasCounter = {};
      fight.fairnessStalled = false;
      this.saveFight(fight, now);
      const seq = this.bumpRoomSeq(now);
      this.broadcast({ ...baseDamageMsg, bossHp: 0, bossMaxHp: prevWaveMaxHp, lethal: false, seq });
      this.broadcast({
        type: 'WAVE_ADVANCED', waveIndex: fight.waveIndex, totalWaves: fight.totalWaves,
        foeName: fight.foeName, bossHp: fight.bossHp, bossMaxHp: fight.bossMaxHp, seq,
      });
      return;
    }

    const lethal = fight.bossHp === 0;
    let rescueEvents: CoopServerMessage[] = [];
    let endNextPhase: 'reward' | 'shop' | 'victory' = 'reward';
    if (lethal) {
      fight.outcome = 'victory';
      fight.endedAt = now;
      fight.timerRemainingMs = this.computeLiveFightTimerMs(fight, now);
      fight.timerUpdatedAt = now;
      fight.serverNow = now;
      rescueEvents = this.revivePlayers(false);
      if (this.getRoomMode(room) === 'lab') {
        const isPeakBoss = room.floor === 6;
        endNextPhase = isPeakBoss ? 'victory' : 'shop';
        const nextFloor = isPeakBoss ? room.floor : room.floor + 1;
        this.sql.exec(
          `UPDATE room_state SET phase = ?, floor = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
          endNextPhase, nextFloor, JSON.stringify(fight), now,
        );
      } else {
        this.sql.exec(`UPDATE room_state SET phase = 'reward', fight_json = ?, updated_at = ? WHERE id = 1`, JSON.stringify(fight), now);
      }
      this.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
    } else {
      this.saveFight(fight, now);
    }

    const seq = this.bumpRoomSeq(now);
    this.broadcast({ ...baseDamageMsg, bossHp: fight.bossHp, bossMaxHp: fight.bossMaxHp, lethal, seq });
    for (const ev of rescueEvents) this.broadcast({ ...ev, seq } as CoopServerMessage);
    if (lethal) this.broadcastFightEnded('victory', 'boss_ko', fight, endNextPhase, seq, this.loadSnapshotOrThrow());
  }

  private onParryReport(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'PARRY_REPORT'>, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight || sender.spectating_fight === 1) return;
    fight.parryByPlayer = { ...(fight.parryByPlayer ?? {}) };

    if (msg.kind === 'windup_start' || msg.kind === 'windup_expired') {
      const durationMs = msg.durationMs ?? msg.msLeft ?? (msg.kind === 'windup_start' ? 5000 : 8000);
      const phase = msg.kind === 'windup_start' ? 'windup' : 'calm';
      fight.parryByPlayer[sender.player_id] = phase;
      return this.broadcastParrySync(fight, sender.player_id, msg.kind, phase, msg.msLeft ?? durationMs, durationMs, now);
    }
    if (sender.caged === 1 || Boolean(fight.movesExhaustedByPlayer?.[sender.player_id])) return;
    const cooldownMs = msg.durationMs ?? msg.msLeft ?? 8000;
    fight.parryByPlayer[sender.player_id] = 'calm';
    fight.totalParries += 1;
    this.broadcastParrySync(fight, sender.player_id, msg.kind, 'calm', cooldownMs, cooldownMs, now);
  }

  private onBoardCounterStatus(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'BOARD_COUNTER_STATUS'>, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight) return;
    if (fight.boardHasCounter[sender.player_id] === msg.hasCounter && fight.fairnessStalled === false) return;
    fight.parryByPlayer = { ...(fight.parryByPlayer ?? {}) };
    fight.boardHasCounter[sender.player_id] = msg.hasCounter;
    fight.fairnessStalled = false;
    this.broadcastParrySync(fight, sender.player_id, 'counter_status', fight.parryByPlayer[sender.player_id] ?? 'calm', fight.parryMsLeft, fight.parryDurationMs, now);
  }

  private onSynergyDelta(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'SYNERGY_DELTA'>, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight || sender.caged === 1 || this.isNonParticipant(fight, sender) || Boolean(fight.movesExhaustedByPlayer?.[sender.player_id])) return;
    for (const [key, delta] of Object.entries(msg.deltas)) {
      if (typeof delta === 'number' && delta > 0) {
        const attr = key as keyof typeof fight.synergy;
        fight.synergy[attr] = (fight.synergy[attr] ?? 0) + delta;
      }
    }
    this.saveFight(fight, now);
    this.broadcast({ type: 'SYNERGY_SYNC', fromPlayerId: sender.player_id, deltas: msg.deltas, synergy: fight.synergy, seq: this.bumpRoomSeq(now) });
  }

  private onPlayerHeartUpdate(room: RoomStateRow, sender: PlayerRow, msg: Msg<'PLAYER_HEART_UPDATE'>, now: number): void {
    const maxHearts = typeof msg.maxHearts === 'number' ? msg.maxHearts : sender.max_hearts;
    const rawClamped = Math.max(0, Math.min(maxHearts, msg.hearts));
    const nextCombo = typeof msg.combo === 'number' ? msg.combo : sender.combo;
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    const inActiveFight = room.phase === 'fight' && fight?.outcome === 'active';

    if (inActiveFight && this.isNonParticipant(fight, sender)) return;
    if (inActiveFight && sender.caged === 1 && rawClamped > 0) return;

    const requestedPersonalCage = inActiveFight && msg.caged === true;
    const effectiveHearts = requestedPersonalCage ? 0 : rawClamped;
    const clampedHearts = room.phase !== 'fight' && room.phase !== 'defeat' && sender.caged === 0 ? Math.max(1, effectiveHearts) : effectiveHearts;
    const newlyCaged = inActiveFight && sender.caged === 0 && (clampedHearts === 0 || requestedPersonalCage);
    this.sql.exec(
      `UPDATE players SET hearts = ?, max_hearts = ?, combo = ?, caged = ?, rescue_progress = ?, last_seen_at = ? WHERE player_id = ?`,
      clampedHearts, maxHearts, nextCombo, newlyCaged ? 1 : sender.caged, newlyCaged ? 0 : sender.rescue_progress, now, sender.player_id,
    );

    const defeatEval = inActiveFight && fight
      ? this.evaluateActiveFightDefeat(this.getRoomMode(room), fight, this.getPlayerRows(), now, true)
      : { defeated: false as const, reason: 'both_caged' as const };
    if (defeatEval.defeated && fight) this.applyFightDefeat(fight, defeatEval.reason, now);
    else if (defeatEval.nextGraceExpiryAt !== undefined) void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);

    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    if (newlyCaged) {
      this.broadcast({
        type: 'PLAYER_CAGED',
        playerId: sender.player_id,
        rescueProgress: 0,
        rescueNeeded: sender.rescue_needed,
        ...(msg.cageReason ? { reason: msg.cageReason } : {}),
        seq,
      });
    }
    this.broadcastPresence(snapshot.players.find(p => p.playerId === sender.player_id)!, 'updated', snapshot.players, seq);
    if (defeatEval.defeated && fight) this.broadcastFightEnded('defeat', defeatEval.reason, fight, 'defeat', seq, snapshot);
  }

  private onFightTimeout(ws: WebSocket, room: RoomStateRow, now: number): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (room.phase !== 'fight' || !fight || fight.outcome !== 'active') {
      if (fight && fight.outcome !== 'active') this.sendCurrentSnapshot(ws);
      return;
    }
    if (fight.timerSec === 0) return this.sendCurrentSnapshot(ws);

    const remainingMs = this.computeLiveFightTimerMs(fight, now);
    if (remainingMs > 0) {
      const chronoEpochMs = computeCoopChronoState(fight.startedAt, now).epochMs;
      return this.sendToSocket(ws, {
        type: 'TIME_SYNC', timerRemainingMs: remainingMs, timerSec: fight.timerSec,
        serverNow: now, fightStartedAt: fight.startedAt, chronoEpochMs, seq: room.seq,
      });
    }
    this.applyFightDefeat(fight, 'timeout', now, true);
    this.broadcastFightEnded('defeat', 'timeout', fight, 'defeat', this.bumpRoomSeq(now), this.loadSnapshotOrThrow());
  }

  private applyFightTimeDelta(
    fight: CoopFightSnapshot,
    deltaSec: number,
    now: number,
  ): { clampedDeltaSec: number; nextRemainingMs: number } {
    const clampedDeltaSec = Math.max(-MAX_NEGATIVE_TIME_DELTA_SEC, Math.min(60, deltaSec));
    const liveMs = this.computeLiveFightTimerMs(fight, now);
    const baseTimerMs = (fight.initialTimerSec ?? fight.timerSec) * 1000;
    const maxRemainingMs = Math.min(COOP_MAX_FIGHT_TIMER_MS, Math.max(liveMs, baseTimerMs + COOP_MAX_CUMULATIVE_TIME_BONUS_MS));
    const nextRemainingMs = Math.max(0, Math.min(maxRemainingMs, liveMs + Math.round(clampedDeltaSec * 1000)));
    fight.timerRemainingMs = nextRemainingMs;
    fight.timerUpdatedAt = now;
    fight.serverNow = now;
    fight.chronoEpochMs = computeCoopChronoState(fight.startedAt, now).epochMs;
    if (nextRemainingMs > fight.timerSec * 1000) fight.timerSec = Math.ceil(nextRemainingMs / 1000);
    this.saveFight(fight, now);
    return { clampedDeltaSec, nextRemainingMs };
  }

  private onTimeDelta(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'TIME_DELTA'>, now: number): void {
    const fight = this.requireActiveFight(ws, room, 'That battle has already ended.');
    if (!fight || sender.caged === 1 || this.isNonParticipant(fight, sender) || Boolean(fight.movesExhaustedByPlayer?.[sender.player_id]) || fight.timerSec === 0) return;

    const { clampedDeltaSec, nextRemainingMs } = this.applyFightTimeDelta(fight, msg.deltaSec, now);
    if (nextRemainingMs <= 0) return this.onFightTimeout(ws, this.getRoomRow() ?? room, now);

    this.broadcast({
      type: 'TIME_SYNC', timerRemainingMs: nextRemainingMs, timerSec: fight.timerSec,
      serverNow: now, fightStartedAt: fight.startedAt, chronoEpochMs: fight.chronoEpochMs,
      deltaSec: clampedDeltaSec, fromPlayerId: sender.player_id, seq: this.bumpRoomSeq(now),
    });
  }

  private onSyncPlayerState(room: RoomStateRow, sender: PlayerRow, msg: Msg<'SYNC_PLAYER_STATE'>, now: number): void {
    const maxHearts = Math.max(1, Math.min(50, Math.round(msg.build.maxHearts)));
    const rawHearts = Math.max(0, Math.min(maxHearts, Math.round(msg.build.hearts)));
    const hearts = room.phase !== 'fight' && room.phase !== 'defeat' && sender.caged === 0 ? Math.max(1, rawHearts) : rawHearts;
    const isLab = this.getRoomMode(room) === 'lab';
    const clampedLabHints =
      isLab && typeof msg.build.startingHints === 'number'
        ? Math.max(0, Math.min(COOP_LAB_MAX_HINTS, Math.round(msg.build.startingHints)))
        : msg.build.startingHints;
    const storedBuild: CoopPlayerBuildState = {
      ...msg.build,
      fighter: room.phase === 'lobby' ? msg.build.fighter : (sender.fighter as CoopFighterName),
      hearts, maxHearts,
      ...(clampedLabHints !== undefined ? { startingHints: clampedLabHints } : {}),
    };
    const nextWardrobeJson = storedBuild.wardrobe ? JSON.stringify(storedBuild.wardrobe) : sender.wardrobe_json;
    if (room.phase !== 'fight') {
      this.sql.exec(`UPDATE players SET build_json = ?, wardrobe_json = ?, hearts = ?, max_hearts = ?, last_seen_at = ? WHERE player_id = ?`, JSON.stringify(storedBuild), nextWardrobeJson, hearts, maxHearts, now, sender.player_id);
    } else {
      this.sql.exec(`UPDATE players SET build_json = ?, wardrobe_json = ?, last_seen_at = ? WHERE player_id = ?`, JSON.stringify(storedBuild), nextWardrobeJson, now, sender.player_id);
    }
    if (msg.lockedNodeId && msg.lockedChallenges !== undefined) {
      const locked = safeJsonParse<Record<string, unknown>>(room.node_challenges_json, {});
      const key = `${sender.player_id}:${msg.lockedNodeId}`;
      if (!Object.prototype.hasOwnProperty.call(locked, key)) {
        locked[key] = msg.lockedChallenges;
        this.sql.exec(`UPDATE room_state SET node_challenges_json = ?, updated_at = ? WHERE id = 1`, JSON.stringify(locked), now);
      }
    }
  }

  private onSubmitFightBreakdown(room: RoomStateRow, sender: PlayerRow, msg: Msg<'SUBMIT_FIGHT_BREAKDOWN'>, now: number): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (!fight || fight.fightId !== msg.fightId) return;
    fight.breakdownByPlayer = { ...(fight.breakdownByPlayer ?? {}), [sender.player_id]: msg.breakdown };
    if (msg.breakdown.wardrobe) {
      this.sql.exec(`UPDATE players SET wardrobe_json = ?, last_seen_at = ? WHERE player_id = ?`, JSON.stringify(msg.breakdown.wardrobe), now, sender.player_id);
    }
    this.saveFight(fight, now);
    this.broadcast({ type: 'FIGHT_BREAKDOWN_UPDATED', fightId: fight.fightId, playerId: sender.player_id, breakdown: msg.breakdown, seq: this.bumpRoomSeq(now) });
  }

  private onSendGift(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'SEND_GIFT'>, now: number): void {
    const roomMode = this.getRoomMode(room);
    const stopGifts = safeJsonParse<Record<string, number>>(room.stop_gifts_json, {});
    const giftCountKey = `${room.phase}:${sender.player_id}`;
    const usedCount = stopGifts[giftCountKey] ?? 0;

    let sanitizedShopGift: CoopShopGiftPayload | undefined;
    let effectiveHealAmount = 1;
    let activeFight: CoopFightSnapshot | null = null;

    if (msg.kind === 'shop_gift') {
      const canSendShopGift =
        (roomMode === 'summit' && (room.phase === 'shop' || room.phase === 'campfire')) ||
        (roomMode === 'lab' && room.phase === 'shop');
      if (!canSendShopGift) {
        return this.sendError(ws, 'INVALID_PHASE', 'Shop and campfire gifts can only be sent during a Summit shop or campfire stop.');
      }
      const rawShopGift = msg.shopGift;
      if (!rawShopGift) {
        return this.sendError(ws, 'INVALID_MESSAGE', 'Missing gift payload.');
      }
      const limit = room.phase === 'campfire' ? MAX_CAMPFIRE_GIFTS_PER_STOP : MAX_SHOP_GIFTS_PER_STOP;
      if (usedCount >= limit) {
        return this.sendError(ws, 'INVALID_MESSAGE', 'You have already used your gift allowance at this stop.');
      }
      if (room.phase === 'shop') {
        if (rawShopGift.giftType === 'heal') {
          effectiveHealAmount = Math.max(1, Math.min(2, Math.round(rawShopGift.healAmount ?? 1)));
          sanitizedShopGift = { giftType: 'heal', healAmount: effectiveHealAmount, ...(rawShopGift.label ? { label: rawShopGift.label } : {}) };
        } else if (rawShopGift.giftType === 'weapon' && rawShopGift.weaponId) {
          const weaponLevel = Math.max(1, Math.min(COOP_MAX_GIFT_WEAPON_LEVEL, Math.round(rawShopGift.weaponLevel ?? 1)));
          sanitizedShopGift = { giftType: 'weapon', weaponId: rawShopGift.weaponId, weaponLevel, ...(rawShopGift.label ? { label: rawShopGift.label } : {}) };
        } else {
          return this.sendError(ws, 'INVALID_MESSAGE', 'Invalid shop gift.');
        }
      } else {
        if (rawShopGift.giftType === 'heal') {
          effectiveHealAmount = Math.max(1, Math.min(COOP_MAX_GIFT_HEAL_AMOUNT, Math.round(rawShopGift.healAmount ?? 2)));
          sanitizedShopGift = { giftType: 'heal', healAmount: effectiveHealAmount, ...(rawShopGift.label ? { label: rawShopGift.label } : {}) };
        } else if (rawShopGift.giftType === 'forge') {
          sanitizedShopGift = { giftType: 'forge', ...(rawShopGift.label ? { label: rawShopGift.label } : {}) };
        } else {
          return this.sendError(ws, 'INVALID_MESSAGE', 'Invalid campfire gift.');
        }
      }
    } else {
      const fight = this.requireActiveFight(ws, room, 'Combat gifts can only be sent during an active battle.');
      if (!fight) return;
      activeFight = fight;
      if (sender.caged === 1 || this.isNonParticipant(fight, sender) || Boolean(fight.movesExhaustedByPlayer?.[sender.player_id])) {
        return this.sendError(ws, 'INVALID_PHASE', 'You cannot send a combat gift right now.');
      }
      if (usedCount >= MAX_COMBAT_GIFTS_PER_FIGHT) {
        return this.sendError(ws, 'INVALID_MESSAGE', 'Gift limit reached for this battle.');
      }
      effectiveHealAmount = 1;
      sanitizedShopGift = undefined;
    }

    const others = this.getPlayerRows().filter(p => p.player_id !== sender.player_id);
    const isHealGift = msg.kind === 'heal' || (msg.kind === 'shop_gift' && sanitizedShopGift?.giftType === 'heal');
    let target = msg.targetPlayerId ? others.find(p => p.player_id === msg.targetPlayerId) : undefined;
    if (!target && others.length > 0) {
      if (isHealGift) {
        const uncaged = others.filter(p => p.caged === 0);
        const candidates = uncaged.length > 0 ? uncaged : others;
        const connected = candidates.filter(p => p.connected === 1);
        const pool = connected.length > 0 ? connected : candidates;
        target = [...pool].sort((a, b) => {
          const canHealDiff = (a.max_hearts > 1 && a.hearts < a.max_hearts ? 0 : 1) - (b.max_hearts > 1 && b.hearts < b.max_hearts ? 0 : 1);
          if (canHealDiff !== 0) return canHealDiff;
          const glassDiff = (a.max_hearts <= 1 ? 1 : 0) - (b.max_hearts <= 1 ? 1 : 0);
          if (glassDiff !== 0) return glassDiff;
          return a.hearts / Math.max(1, a.max_hearts) - b.hearts / Math.max(1, b.max_hearts);
        })[0];
      } else {
        target = others.find(p => p.connected === 1) ?? others[0];
      }
    }
    if (!target) return;

    stopGifts[giftCountKey] = usedCount + 1;
    this.sql.exec(`UPDATE room_state SET stop_gifts_json = ?, updated_at = ? WHERE id = 1`, JSON.stringify(stopGifts), now);

    let healedTarget = false;
    if (isHealGift && target.caged === 0) {
      const nextHearts = Math.min(target.max_hearts, target.hearts + effectiveHealAmount);
      if (nextHearts !== target.hearts) {
        this.sql.exec(`UPDATE players SET hearts = ? WHERE player_id = ?`, nextHearts, target.player_id);
        healedTarget = true;
      }
    }
    let cleanseTimeSync: Omit<Extract<CoopServerMessage, { type: 'TIME_SYNC' }>, 'seq'> | null = null;
    if (roomMode === 'lab' && msg.kind === 'cleanse' && activeFight && activeFight.timerSec > 0) {
      const { clampedDeltaSec, nextRemainingMs } = this.applyFightTimeDelta(activeFight, LAB_CLEANSE_GIFT_TIME_BONUS_SEC, now);
      cleanseTimeSync = {
        type: 'TIME_SYNC',
        timerRemainingMs: nextRemainingMs,
        timerSec: activeFight.timerSec,
        serverNow: now,
        fightStartedAt: activeFight.startedAt,
        chronoEpochMs: activeFight.chronoEpochMs,
        deltaSec: clampedDeltaSec,
        fromPlayerId: sender.player_id,
      };
    }
    const seq = this.bumpRoomSeq(now);
    this.broadcast({ type: 'GIFT_RECEIVED', fromPlayerId: sender.player_id, toPlayerId: target.player_id, kind: msg.kind, shopGift: sanitizedShopGift, label: msg.label, seq });
    if (cleanseTimeSync) {
      this.broadcast({ ...cleanseTimeSync, seq: this.bumpRoomSeq(now) });
    }
    if (healedTarget) {
      const snapshot = this.loadSnapshotOrThrow();
      this.broadcastPresence(snapshot.players.find(p => p.playerId === target.player_id)!, 'updated', snapshot.players, seq);
    }
  }

  private onSetPhase(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, msg: Msg<'SET_PHASE'>, now: number): void {
    if (!this.isEffectiveLeader(sender, this.getPlayerRows())) {
      return this.sendError(ws, 'NOT_HOST', 'Only the host can move the party to a new screen.');
    }
    const fromPhase = room.phase as CoopPhase;
    const roomMode = this.getRoomMode(room);
    const allowedFromPhase = ALLOWED_SET_PHASE_TRANSITIONS[fromPhase];
    const allowedInMode = Boolean(
      allowedFromPhase?.has(msg.phase) ||
      (roomMode === 'adventure' && fromPhase === 'lobby' && msg.phase === 'preview'),
    );
    if (!allowedInMode) {
      this.sendError(ws, 'INVALID_PHASE', 'Cannot jump directly to that screen right now.');
      return this.sendCurrentSnapshot(ws);
    }
    const nextNodeId = msg.currentNodeId !== undefined ? msg.currentNodeId : room.current_node_id;
    const existingFight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    const preserveFight =
      msg.phase === 'victory' || msg.phase === 'defeat' ||
      (msg.phase === 'fight' && fromPhase === 'fight' && existingFight?.outcome === 'active' && (nextNodeId === null || existingFight.nodeId === nextNodeId));

    const nextAct = msg.phase === 'lobby' ? 1 : typeof msg.act === 'number' ? msg.act : room.act;
    const nextFloor = msg.phase === 'lobby' ? 1 : typeof msg.floor === 'number' ? msg.floor : room.floor;
    const resolvedNodeId = msg.phase === 'lobby' ? null : nextNodeId;
    this.sql.exec(
      `UPDATE room_state SET phase = ?, act = ?, floor = ?, current_node_id = ?, fight_json = ?, stop_gifts_json = '{}', updated_at = ? WHERE id = 1`,
      msg.phase, nextAct, nextFloor,
      resolvedNodeId, preserveFight ? room.fight_json : null, now,
    );
    if (msg.phase === 'lobby') {
      this.sql.exec(`UPDATE room_state SET seed = ?, node_challenges_json = '{}' WHERE id = 1`, generateSeed());
      this.sql.exec(`UPDATE players SET ready = 0, phase_ready = 0, spectating_fight = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, hearts = max_hearts, combo = 0, build_json = NULL`);
    } else if (msg.phase !== 'fight' && msg.phase !== 'defeat') {
      this.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0, voted_node_id = NULL, caged = 0, rescue_progress = 0, hearts = CASE WHEN hearts <= 0 THEN 1 ELSE hearts END`);
    } else {
      this.sql.exec(`UPDATE players SET phase_ready = 0, voted_node_id = NULL`);
    }
    this.finishPhaseAdvance(fromPhase, msg.phase, now);
  }

  // -------------------------------------------------------------------------
  // Lifecycle, SQLite & Broadcast Helpers
  // -------------------------------------------------------------------------

  private getRoomMode = (room: RoomStateRow): CoopRoomMode => (isCoopRoomMode(room.mode) ? room.mode : 'summit');

  private canSwapIdentity(room: RoomStateRow, player: PlayerRow): boolean {
    return room.phase === 'lobby' || (this.getRoomMode(room) === 'adventure' && (room.phase !== 'fight' || player.spectating_fight === 1));
  }

  private rejectSocket(client: WebSocket, server: WebSocket, code: CoopErrorCode, message: string, closeCode: number, closeReason: string): Response {
    this.ctx.acceptWebSocket(server, ['rejected']);
    this.sendToSocket(server, { type: 'ERROR', code, message });
    try { server.close(closeCode, closeReason); } catch { /* ignore */ }
    return new Response(null, { status: 101, webSocket: client });
  }

  private requireActiveFight(ws: WebSocket, room: RoomStateRow, errMsg: string): CoopFightSnapshot | null {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (fight && fight.outcome !== 'active') return null;
    if (room.phase !== 'fight' || !fight) { this.sendError(ws, 'INVALID_PHASE', errMsg); return null; }
    return fight;
  }

  private isNonParticipant(fight: CoopFightSnapshot, player: PlayerRow): boolean {
    return player.spectating_fight === 1 || Boolean(fight.activeFighterIds && !fight.activeFighterIds.includes(player.player_id));
  }

  private requireAdventureLeader(ws: WebSocket, room: RoomStateRow, sender: PlayerRow, modeErr: string, hostErr: string, now: number): RoomStateRow | null {
    if (this.getRoomMode(room) !== 'adventure') { this.sendError(ws, 'INVALID_PHASE', modeErr); return null; }
    this.reapExpiredAdventurePlayers(now);
    const refreshed = this.getRoomRow() ?? room;
    const currentSender = this.getPlayerRow(sender.player_id) ?? sender;
    if (!this.isEffectiveLeader(currentSender, this.getPlayerRows())) { this.sendError(ws, 'NOT_HOST', hostErr); return null; }
    return refreshed;
  }

  private promoteHostIfNeeded(remaining: PlayerRow[], preferConnected = true): string | null {
    if (remaining.length === 0 || remaining.some(p => p.role === 'host')) return null;
    const nextHost = (preferConnected ? remaining.find(p => p.connected === 1) : undefined) ?? remaining[0];
    this.sql.exec(`UPDATE players SET role = 'host' WHERE player_id = ?`, nextHost.player_id);
    return nextHost.player_id;
  }

  private revivePlayers(includeZeroHearts: boolean): CoopServerMessage[] {
    const events: CoopServerMessage[] = [];
    for (const p of this.getPlayerRows()) {
      if (p.caged !== 1 && (!includeZeroHearts || p.hearts > 0)) continue;
      const base = includeZeroHearts ? Math.max(p.hearts, COOP_REVIVE_HEARTS) : COOP_REVIVE_HEARTS;
      const hearts = Math.max(1, Math.min(base, p.max_hearts));
      this.sql.exec(`UPDATE players SET caged = 0, rescue_progress = 0, hearts = ? WHERE player_id = ?`, hearts, p.player_id);
      if (!includeZeroHearts) events.push({ type: 'PLAYER_REVIVED', playerId: p.player_id, hearts, reason: 'fight_won', seq: 0 });
    }
    return events;
  }

  private applyFightDefeat(fight: CoopFightSnapshot, reason: 'both_caged' | 'out_of_moves' | 'timeout', now: number, zeroTimer = false): void {
    fight.outcome = 'defeat';
    fight.defeatReason = reason;
    fight.endedAt = now;
    fight.timerRemainingMs = zeroTimer ? 0 : this.computeLiveFightTimerMs(fight, now);
    fight.timerUpdatedAt = now;
    fight.serverNow = now;
    this.sql.exec(`UPDATE room_state SET phase = 'defeat', fight_json = ?, updated_at = ? WHERE id = 1`, JSON.stringify(fight), now);
    this.sql.exec(`UPDATE players SET phase_ready = 0, spectating_fight = 0`);
  }

  private finishPhaseAdvance(fromPhase: CoopPhase, toPhase: CoopPhase, now: number): void {
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    this.broadcast({ type: 'PHASE_ADVANCED', fromPhase, toPhase, act: snapshot.act, floor: snapshot.floor, seq });
    this.broadcastSnapshots(snapshot);
  }

  private refreshRoomState(now: number): void {
    const room = this.getRoomRow();
    if (!room) return;
    if (this.getRoomMode(room) === 'adventure') this.reapExpiredAdventurePlayers(now);
    const fresh = this.getRoomRow();
    if (fresh?.phase === 'fight') this.checkActiveFightDefeatAfterRosterChange(fresh, now, { respectReconnectGrace: true });
  }

  private getActiveFightParticipants(roomMode: CoopRoomMode, fight: CoopFightSnapshot, players: PlayerRow[]): PlayerRow[] {
    if (roomMode !== 'adventure') return players;
    const activeIds = fight.activeFighterIds ? new Set(fight.activeFighterIds) : null;
    return players.filter(p => p.spectating_fight === 0 && (!activeIds || activeIds.has(p.player_id)));
  }

  private evaluateActiveFightDefeat(
    roomMode: CoopRoomMode, fight: CoopFightSnapshot, players: PlayerRow[], now: number, respectReconnectGrace: boolean,
  ): { defeated: boolean; reason: 'both_caged' | 'out_of_moves'; nextGraceExpiryAt?: number } {
    const participants = this.getActiveFightParticipants(roomMode, fight, players);
    const isDone = (p: PlayerRow) => p.caged === 1 || Boolean(fight.movesExhaustedByPlayer?.[p.player_id]);
    const connected = participants.filter(p => p.connected === 1);
    const freshDisconnected = respectReconnectGrace
      ? participants.filter(p => p.connected === 0 && now - p.last_seen_at < ACTIVE_FIGHT_DISCONNECT_GRACE_MS)
      : [];
    const considered = [...connected, ...freshDisconnected];
    if (considered.length === 0) return { defeated: false, reason: 'both_caged' };
    if (considered.every(isDone)) {
      return { defeated: true, reason: considered.every(p => p.caged === 1) ? 'both_caged' : 'out_of_moves' };
    }
    if (respectReconnectGrace && connected.length > 0 && connected.every(isDone) && freshDisconnected.length > 0) {
      const activeFresh = freshDisconnected.filter(p => !isDone(p));
      if (activeFresh.length > 0) {
        return { defeated: false, reason: 'both_caged', nextGraceExpiryAt: Math.min(...activeFresh.map(p => p.last_seen_at + ACTIVE_FIGHT_DISCONNECT_GRACE_MS)) };
      }
    }
    return { defeated: false, reason: 'both_caged' };
  }

  private checkActiveFightDefeatAfterRosterChange(room: RoomStateRow, now: number, opts?: { respectReconnectGrace?: boolean }): void {
    const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
    if (!fight || fight.outcome !== 'active') return;
    const defeatEval = this.evaluateActiveFightDefeat(this.getRoomMode(room), fight, this.getPlayerRows(), now, Boolean(opts?.respectReconnectGrace));
    if (defeatEval.defeated) {
      this.applyFightDefeat(fight, defeatEval.reason, now);
      this.broadcastFightEnded('defeat', defeatEval.reason, fight, 'defeat', this.bumpRoomSeq(now), this.loadSnapshotOrThrow());
    } else if (defeatEval.nextGraceExpiryAt !== undefined) {
      void this.scheduleGraceAlarmIfEarlier(now, defeatEval.nextGraceExpiryAt + 100);
    }
  }

  private broadcastDepartures(departed: PlayerRow[], promotedHostId: string | null, now: number, sendSnap: boolean, excludeWs?: WebSocket): void {
    const seq = this.bumpRoomSeq(now);
    const snapshot = this.loadSnapshotOrThrow();
    for (const p of departed) this.broadcastPresence({ ...this.rowToPlayerInfo(p), connected: false }, 'disconnected', snapshot.players, seq, excludeWs);
    if (promotedHostId) {
      const promoted = snapshot.players.find(p => p.playerId === promotedHostId);
      if (promoted) this.broadcastPresence(promoted, 'updated', snapshot.players, seq, excludeWs);
    }
    if (sendSnap) this.broadcastSnapshots(snapshot);
  }

  private reapExpiredAdventurePlayers(now: number): boolean {
    const expired = this.getPlayerRows().filter(p => p.connected === 0 && now - p.last_seen_at > COOP_RECONNECT_GRACE_MS);
    if (expired.length === 0) return false;
    for (const p of expired) this.sql.exec(`DELETE FROM players WHERE player_id = ?`, p.player_id);
    const remaining = this.getPlayerRows();
    this.broadcastDepartures(expired, this.promoteHostIfNeeded(remaining, true), now, remaining.length > 0);
    const room = this.getRoomRow();
    if (room?.phase === 'fight') this.checkActiveFightDefeatAfterRosterChange(room, now, { respectReconnectGrace: true });
    return true;
  }

  private insertFreshRoom(code: string, mode: CoopRoomMode, now: number): void {
    this.sql.exec(`DELETE FROM banned_identities;`);
    this.sql.exec(
      `INSERT OR REPLACE INTO room_state (
        id, code, mode, adventure_level_id, phase, seed, ascension, theme_packs, act, floor,
        current_node_id, created_at, updated_at, seq, fight_json, node_challenges_json, stop_gifts_json
      ) VALUES (1, ?, ?, NULL, 'lobby', ?, 0, '[]', 1, 1, NULL, ?, ?, 1, NULL, '{}', '{}')`,
      code, mode, generateSeed(), now, now,
    );
  }

  private isBannedIdentity(playerId: string, sessionToken: string | null): boolean {
    if (sqlOne<{ key: string }>(this.sql, `SELECT key FROM banned_identities WHERE key = ?`, `pid:${playerId}`)) {
      return true;
    }
    if (sessionToken && sqlOne<{ key: string }>(this.sql, `SELECT key FROM banned_identities WHERE key = ?`, `tok:${sessionToken}`)) {
      return true;
    }
    return false;
  }

  private ensureRoomRow(code: string, now: number, mode: CoopRoomMode = 'summit'): RoomStateRow {
    const existing = this.getRoomRow();
    if (existing) return existing;
    this.insertFreshRoom(code, mode, now);
    return this.getRoomRow()!;
  }

  private getRoomRow = (): RoomStateRow | null => sqlOne<RoomStateRow>(this.sql, `SELECT * FROM room_state WHERE id = 1`);
  private getPlayerRows = (): PlayerRow[] => sqlAll<PlayerRow>(this.sql, `SELECT * FROM players ORDER BY joined_order ASC`);
  private getPlayerRow = (playerId: string): PlayerRow | null => sqlOne<PlayerRow>(this.sql, `SELECT * FROM players WHERE player_id = ?`, playerId);
  private saveFight(fight: CoopFightSnapshot, now: number): void {
    this.sql.exec(`UPDATE room_state SET fight_json = ?, updated_at = ? WHERE id = 1`, JSON.stringify(fight), now);
  }
  private bumpRoomSeq(now: number): number {
    return sqlOne<{ seq: number }>(this.sql, `UPDATE room_state SET seq = seq + 1, updated_at = ? WHERE id = 1 RETURNING seq`, now)?.seq ?? 1;
  }

  private isEffectiveLeader(sender: PlayerRow, players: PlayerRow[]): boolean {
    if (sender.role === 'host') return true;
    if (players.some(p => p.role === 'host' && p.connected === 1)) return false;
    return players.find(p => p.connected === 1)?.player_id === sender.player_id;
  }

  private buildMapVotes = (players: PlayerRow[]): Record<string, string | null> =>
    Object.fromEntries(players.map(p => [p.player_id, p.voted_node_id]));
  private buildPhaseReady = (players: PlayerRow[]): Record<string, boolean> =>
    Object.fromEntries(players.map(p => [p.player_id, p.phase_ready === 1]));

  private computeLiveFightTimerMs(fight: CoopFightSnapshot, now: number): number {
    const baseMs = typeof fight.timerRemainingMs === 'number' ? fight.timerRemainingMs : fight.timerSec * 1000;
    if (fight.outcome !== 'active') return Math.max(0, Math.round(baseMs));
    return Math.max(0, Math.round(baseMs - Math.max(0, now - (fight.timerUpdatedAt ?? fight.startedAt))));
  }

  private rowToPlayerInfo(row: PlayerRow): CoopPlayerInfo {
    const build = safeJsonParse<CoopPlayerBuildState | null>(row.build_json, null);
    const wardrobe = safeJsonParse<CoopWardrobeLoadout | null>(row.wardrobe_json, null) ?? build?.wardrobe ?? null;
    return {
      playerId: row.player_id, role: row.role as CoopRole, name: row.name, fighter: row.fighter as CoopFighterName,
      ready: row.ready === 1, connected: row.connected === 1, lastSeenAt: row.last_seen_at,
      hearts: row.hearts, maxHearts: row.max_hearts, combo: row.combo, caged: row.caged === 1,
      rescueProgress: row.rescue_progress, rescueNeeded: row.rescue_needed, votedNodeId: row.voted_node_id,
      phaseReady: row.phase_ready === 1, spectatingFight: row.spectating_fight === 1,
      ...(build ? { build } : {}), ...(wardrobe ? { wardrobe } : {}), ...(build?.highlights ? { highlights: build.highlights } : {}),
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
          chronoEpochMs: computeCoopChronoState(rawFight.startedAt, rawFight.outcome === 'active' ? now : (rawFight.endedAt ?? now)).epochMs,
        }
      : null;
    const lockedNodeChallenges = safeJsonParse<Record<string, unknown>>(room.node_challenges_json, {});
    const requiredTraits = mode === 'lab' ? computeCoopPartyRequiredTraits(players.map(p => p.fighter)) : [];
    return {
      code: room.code, mode,
      ...(room.adventure_level_id !== null ? { adventureLevelId: room.adventure_level_id } : mode === 'adventure' ? { adventureLevelId: null } : {}),
      phase: room.phase as CoopPhase, createdAt: room.created_at, updatedAt: room.updated_at,
      seed: room.seed, ascension: room.ascension, themePacks: safeJsonParse<CoopThemePackId[]>(room.theme_packs, []),
      act: room.act, floor: room.floor, currentNodeId: room.current_node_id,
      players: players.map(p => this.rowToPlayerInfo(p)),
      mapVotes: this.buildMapVotes(players), phaseReady: this.buildPhaseReady(players),
      ...(requiredTraits.length > 0 ? { requiredTraits } : {}),
      ...(Object.keys(lockedNodeChallenges).length > 0 ? { lockedNodeChallenges } : {}),
      fight, seq: room.seq,
    };
  }

  private loadSnapshotOrThrow(): CoopRoomSnapshot {
    const room = this.getRoomRow();
    if (!room) throw new Error('CoopRoom state missing.');
    return this.buildSnapshot(room, this.getPlayerRows());
  }

  private getSocketIdentity(ws: WebSocket): SocketAttachment | null {
    const attached = ws.deserializeAttachment() as SocketAttachment | null | undefined;
    if (attached && typeof attached.playerId === 'string') return attached;
    const tags = this.ctx.getTags(ws);
    if (tags.length > 0 && tags[0] !== 'rejected') {
      const player = this.getPlayerRow(tags[0]);
      const room = this.getRoomRow();
      if (player && room) return { playerId: player.player_id, sessionToken: player.session_token, code: room.code };
    }
    return null;
  }

  private sendToSocket(ws: WebSocket, msg: CoopServerMessage): void {
    try { ws.send(JSON.stringify(msg)); } catch { /* socket already closing */ }
  }
  private sendError = (ws: WebSocket, code: CoopErrorCode, message: string): void => this.sendToSocket(ws, { type: 'ERROR', code, message });
  private sendSnapshotTo(ws: WebSocket, player: PlayerRow): void {
    this.sendToSocket(ws, { type: 'SNAPSHOT', snapshot: this.loadSnapshotOrThrow(), yourPlayerId: player.player_id, sessionToken: player.session_token });
  }
  private sendCurrentSnapshot(ws: WebSocket): void {
    const id = this.getSocketIdentity(ws);
    const player = id ? this.getPlayerRow(id.playerId) : null;
    if (player) this.sendSnapshotTo(ws, player);
  }

  private broadcastPresence(
    player: CoopPlayerInfo, event: 'joined' | 'reconnected' | 'disconnected' | 'updated',
    players: CoopPlayerInfo[], seq: number, exclude?: WebSocket,
  ): void {
    this.broadcast({ type: 'PLAYER_PRESENCE', player, event, players, seq }, exclude);
  }

  private broadcastParrySync(
    fight: CoopFightSnapshot, playerId: string,
    kind: Extract<CoopServerMessage, { type: 'PARRY_SYNC' }>['kind'],
    parryPhase: CoopFightSnapshot['parryPhase'], parryMsLeft: number, parryDurationMs: number, now: number,
  ): void {
    this.saveFight(fight, now);
    this.broadcast({
      type: 'PARRY_SYNC', fromPlayerId: playerId, kind, parryPhase, parryMsLeft, parryDurationMs,
      fairnessStalled: false, parryStallsUsed: fight.parryStallsUsed, boardHasCounter: fight.boardHasCounter,
      parryByPlayer: fight.parryByPlayer, playerSpecific: true, totalParries: fight.totalParries, seq: this.bumpRoomSeq(now),
    });
  }

  private broadcastFightEnded(
    outcome: 'victory' | 'defeat', reason: 'boss_ko' | 'both_caged' | 'out_of_moves' | 'timeout',
    fight: CoopFightSnapshot, nextPhase: 'reward' | 'shop' | 'victory' | 'defeat', seq: number, snapshot: CoopRoomSnapshot,
  ): void {
    this.broadcast({ type: 'FIGHT_ENDED', outcome, reason, fight, nextPhase, seq });
    this.broadcastSnapshots(snapshot);
  }

  private broadcastSnapshots(snapshot: CoopRoomSnapshot): void {
    const playersById = new Map(this.getPlayerRows().map(p => [p.player_id, p]));
    for (const ws of this.ctx.getWebSockets()) {
      const identity = this.getSocketIdentity(ws);
      const player = identity ? playersById.get(identity.playerId) : undefined;
      if (player && identity && identity.sessionToken === player.session_token) {
        this.sendToSocket(ws, { type: 'SNAPSHOT', snapshot, yourPlayerId: player.player_id, sessionToken: player.session_token });
      }
    }
  }

  private broadcast(msg: CoopServerMessage, exclude?: WebSocket): void {
    const serialized = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude || (this.ctx.getTags?.(ws)?.includes('rejected') ?? false)) continue;
      try { ws.send(serialized); } catch { /* ignore closed sockets */ }
    }
  }

  private async scheduleGraceAlarmIfEarlier(now: number, wakeAt: number): Promise<void> {
    const clampedWake = Math.max(now + 100, Math.min(wakeAt, now + COOP_ROOM_IDLE_TTL_MS));
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > clampedWake) await this.ctx.storage.setAlarm(clampedWake);
  }

  private async scheduleIdleCleanup(now: number): Promise<void> {
    let target = now + COOP_ROOM_IDLE_TTL_MS;
    const room = this.getRoomRow();
    if (room?.phase === 'fight') {
      const fight = safeJsonParse<CoopFightSnapshot | null>(room.fight_json, null);
      if (fight?.outcome === 'active') {
        const defeatEval = this.evaluateActiveFightDefeat(this.getRoomMode(room), fight, this.getPlayerRows(), now, true);
        if (defeatEval.nextGraceExpiryAt !== undefined) {
          target = Math.max(now + 100, Math.min(target, defeatEval.nextGraceExpiryAt + 100));
        }
      }
    }
    await this.ctx.storage.setAlarm(target);
  }
}
