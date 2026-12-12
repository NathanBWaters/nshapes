/**
 * Starfall Summit 2P Co-Op — Cross-Platform WebSocket Client.
 *
 * Pure TypeScript over standard WebSocket + fetch (works identically on Expo
 * Web, React Native Hermes iOS/Android, and Jest Node tests with zero native
 * dependencies).
 *
 * Strictly obeys NShapes performance & battery guardrails:
 *   - Uses `getIsAppActive` / `subscribeAppActive` from `@/utils/appLifecycle`
 *     (never attaches raw `AppState` or `visibilitychange` listeners).
 *   - Registers its ping heartbeat interval with `registerInterval` from
 *     `@/utils/perfWatchdog`, automatically pausing and unregistering the
 *     interval whenever the app goes inactive or the socket disconnects.
 */
import { getIsAppActive, subscribeAppActive } from '@/utils/appLifecycle';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  buildCoopHttpUrl,
  buildCoopWsUrl,
  resolveCoopServerConfig,
  type CoopServerConfig,
} from './config';
import {
  normalizeRoomCode,
  parseCreateRoomResponse,
  parseServerMessage,
  type CoopClientMessage,
  type CoopCreateRoomResponse,
  type CoopEmoteKind,
  type CoopFighterName,
  type CoopGiftKind,
  type CoopNodeKind,
  type CoopPhase,
  type CoopPlayerBuildState,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
  type CoopRoomMode,
  type CoopRoomSnapshot,
  type CoopServerMessage,
  type CoopShopGiftPayload,
  type CoopSynergyCounters,
} from './protocol';

export type CoopConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface CoopWebSocketLike {
  readonly readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type CoopWebSocketCtor = new (url: string) => CoopWebSocketLike;

export interface CoopClientOptions {
  serverUrl?: string;
  playerId?: string;
  name?: string;
  fighter?: CoopFighterName;
  mode?: CoopRoomMode;
  heartbeatMs?: number;
  maxReconnectAttempts?: number;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  WebSocketImpl?: CoopWebSocketCtor;
  fetchImpl?: typeof fetch;
}

export interface CoopCreateRoomResult extends CoopCreateRoomResponse {
  serverUrl: string;
}

const WS_OPEN = 1;
const DEFAULT_HEARTBEAT_MS = 20_000;
const DEFAULT_MAX_RECONNECT_ATTEMPTS = 8;
const DEFAULT_BASE_RECONNECT_DELAY_MS = 600;
const DEFAULT_MAX_RECONNECT_DELAY_MS = 10_000;

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p_${crypto.randomUUID().slice(0, 12)}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36).slice(-4);
  return `p_${ts}${rand}`;
}

function defaultWebSocketCtor(): CoopWebSocketCtor {
  if (typeof WebSocket === 'undefined') {
    throw new Error('Global WebSocket is unavailable in this runtime.');
  }
  return WebSocket as unknown as CoopWebSocketCtor;
}

function defaultFetch(): typeof fetch {
  if (typeof fetch === 'undefined') {
    throw new Error('Global fetch is unavailable in this runtime.');
  }
  return fetch;
}

/**
 * Create a new Co-Op room (`'summit'` by default, or `'adventure'`) via `POST /room`.
 */
export async function createCoopRoom(options?: {
  serverUrl?: string;
  mode?: CoopRoomMode;
  fetchImpl?: typeof fetch;
}): Promise<CoopCreateRoomResult> {
  const config = resolveCoopServerConfig({ explicitServerUrl: options?.serverUrl });
  const fetchFn = options?.fetchImpl ?? defaultFetch();
  const res = await fetchFn(buildCoopHttpUrl(config, '/room'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(options?.mode ? { body: JSON.stringify({ mode: options.mode }) } : {}),
  });

  if (!res.ok) {
    throw new Error(`Failed to create co-op room (HTTP ${res.status})`);
  }

  const json: unknown = await res.json();
  const parsed = parseCreateRoomResponse(json);
  if (!parsed) {
    throw new Error('Invalid create-room response from co-op server.');
  }

  return {
    ...parsed,
    serverUrl: config.httpBaseUrl,
  };
}

/**
 * Probe `GET /health` on the co-op worker.
 */
export async function checkCoopServerHealth(options?: {
  serverUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  try {
    const config = resolveCoopServerConfig({ explicitServerUrl: options?.serverUrl });
    const fetchFn = options?.fetchImpl ?? defaultFetch();
    const res = await fetchFn(buildCoopHttpUrl(config, '/health'), { method: 'GET' });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: unknown };
    return data?.ok === true;
  } catch {
    return false;
  }
}

export class CoopClient {
  private readonly config: CoopServerConfig;
  private readonly wsCtor: CoopWebSocketCtor;
  private readonly fetchFn: typeof fetch;
  private readonly heartbeatMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;

  private playerId: string;
  private playerName: string;
  private fighter?: CoopFighterName;
  private roomMode?: CoopRoomMode;
  private roomCode: string | null = null;
  private sessionToken: string | null = null;

  private ws: CoopWebSocketLike | null = null;
  private status: CoopConnectionStatus = 'idle';
  private snapshot: CoopRoomSnapshot | null = null;

  private intentionalClose = false;
  private disposed = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingReconnectOnResume = false;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private unregisterHeartbeat: (() => void) | null = null;
  private unsubLifecycle: (() => void) | null = null;

  private readonly snapshotListeners = new Set<(snapshot: CoopRoomSnapshot) => void>();
  private readonly messageListeners = new Set<(msg: CoopServerMessage) => void>();
  private readonly statusListeners = new Set<(status: CoopConnectionStatus, detail?: string) => void>();
  private readonly errorListeners = new Set<(err: { code: string; message: string }) => void>();

  constructor(options: CoopClientOptions = {}) {
    this.config = resolveCoopServerConfig({ explicitServerUrl: options.serverUrl });
    this.wsCtor = options.WebSocketImpl ?? defaultWebSocketCtor();
    this.fetchFn = options.fetchImpl ?? defaultFetch();
    this.heartbeatMs = Math.max(1000, options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS);
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? DEFAULT_MAX_RECONNECT_ATTEMPTS;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? DEFAULT_BASE_RECONNECT_DELAY_MS;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? DEFAULT_MAX_RECONNECT_DELAY_MS;

    this.playerId = options.playerId?.trim() || generatePlayerId();
    this.playerName = options.name?.trim() || 'Climber';
    this.fighter = options.fighter;
    this.roomMode = options.mode;

    this.unsubLifecycle = subscribeAppActive(active => this.handleAppActiveChange(active));
  }

  // -------------------------------------------------------------------------
  // State Inspection
  // -------------------------------------------------------------------------

  getServerConfig(): CoopServerConfig {
    return this.config;
  }

  getStatus(): CoopConnectionStatus {
    return this.status;
  }

  getSnapshot(): CoopRoomSnapshot | null {
    return this.snapshot;
  }

  getPlayerId(): string {
    return this.playerId;
  }

  getRoomCode(): string | null {
    return this.roomCode;
  }

  getSessionToken(): string | null {
    return this.sessionToken;
  }

  getLocalPlayer(): CoopPlayerInfo | null {
    return this.snapshot?.players.find(p => p.playerId === this.playerId) ?? null;
  }

  getAllyPlayer(): CoopPlayerInfo | null {
    return this.snapshot?.players.find(p => p.playerId !== this.playerId) ?? null;
  }

  // -------------------------------------------------------------------------
  // Subscriptions
  // -------------------------------------------------------------------------

  onSnapshot(listener: (snapshot: CoopRoomSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    if (this.snapshot) {
      try {
        listener(this.snapshot);
      } catch {
        /* isolate listener failures */
      }
    }
    return () => {
      this.snapshotListeners.delete(listener);
    };
  }

  onMessage(listener: (msg: CoopServerMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => {
      this.messageListeners.delete(listener);
    };
  }

  onStatusChange(listener: (status: CoopConnectionStatus, detail?: string) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onError(listener: (err: { code: string; message: string }) => void): () => void {
    this.errorListeners.add(listener);
    return () => {
      this.errorListeners.delete(listener);
    };
  }

  // -------------------------------------------------------------------------
  // Connection & Lifecycle
  // -------------------------------------------------------------------------

  /** Allocate a fresh 4-char room via `POST /room` without automatically connecting. */
  async createRoom(opts?: { mode?: CoopRoomMode }): Promise<CoopCreateRoomResult> {
    if (this.disposed) {
      throw new Error('CoopClient has been disposed.');
    }
    const mode = opts?.mode ?? this.roomMode;
    return createCoopRoom({
      serverUrl: this.config.httpBaseUrl,
      mode,
      fetchImpl: this.fetchFn,
    });
  }

  /** Allocate a fresh 4-char room via `POST /room` and immediately connect as Host. */
  async createAndJoin(opts?: {
    name?: string;
    fighter?: CoopFighterName;
    mode?: CoopRoomMode;
  }): Promise<CoopCreateRoomResult> {
    if (this.disposed) {
      throw new Error('CoopClient has been disposed.');
    }
    const mode = opts?.mode ?? this.roomMode;
    const created = await this.createRoom({ mode });
    this.connect(created.code, { ...opts, mode });
    return created;
  }

  /** Connect (or reconnect) to an existing 4-char co-op room over WebSocket. */
  connect(
    code: string,
    opts?: {
      playerId?: string;
      name?: string;
      fighter?: CoopFighterName;
      sessionToken?: string;
      mode?: CoopRoomMode;
    },
  ): void {
    if (this.disposed) return;

    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      this.intentionalClose = true;
      this.pendingReconnectOnResume = false;
      this.clearReconnectTimer();
      this.teardownSocket(1000, 'invalid_room_code');
      this.setStatus('error', 'Invalid 4-character room code');
      this.emitError('ROOM_NOT_FOUND', 'Room code must be 4 letters or numbers.');
      return;
    }

    const prevPlayerId = this.playerId;
    if (opts?.playerId) this.playerId = opts.playerId.trim() || this.playerId;
    if (opts?.name) this.playerName = opts.name.trim() || this.playerName;
    if (opts?.fighter) this.fighter = opts.fighter;
    if (opts?.sessionToken) this.sessionToken = opts.sessionToken;
    if (opts?.mode) this.roomMode = opts.mode;

    if (this.roomCode !== normalized || this.playerId !== prevPlayerId) {
      this.sessionToken = opts?.sessionToken ?? null;
      this.snapshot = null;
    }

    this.roomCode = normalized;
    this.intentionalClose = false;
    this.pendingReconnectOnResume = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.openSocket(false);
  }

  /** Immediately trigger a reconnect (or refresh snapshot if already open). */
  reconnectNow(): void {
    if (this.disposed || !this.roomCode) return;
    if (this.ws && this.ws.readyState === WS_OPEN) {
      this.requestSnapshot();
      return;
    }
    this.intentionalClose = false;
    this.pendingReconnectOnResume = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.openSocket(true);
  }

  /** Cleanly close the active WebSocket connection without disposing subscriptions. */
  disconnect(): void {
    this.intentionalClose = true;
    this.pendingReconnectOnResume = false;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.teardownSocket(1000, 'client_disconnect');
    this.setStatus('disconnected');
  }

  /** Permanently close the client, cancel timers, and unsubscribe lifecycle hooks. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disconnect();
    this.unsubLifecycle?.();
    this.unsubLifecycle = null;
    this.snapshotListeners.clear();
    this.messageListeners.clear();
    this.statusListeners.clear();
    this.errorListeners.clear();
  }

  // -------------------------------------------------------------------------
  // Typed Send Helpers
  // -------------------------------------------------------------------------

  send(msg: CoopClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WS_OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  updateLobby(patch: Omit<Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>, 'type'>): boolean {
    if (patch.fighter) this.fighter = patch.fighter;
    if (patch.name) this.playerName = patch.name;
    return this.send({ type: 'UPDATE_LOBBY', ...patch });
  }

  startClimb(opts?: Omit<Extract<CoopClientMessage, { type: 'START_CLIMB' }>, 'type'>): boolean {
    return this.send({ type: 'START_CLIMB', ...opts });
  }

  voteNode(
    nodeId: string | null,
    opts?: {
      nodeKind?: CoopNodeKind;
      nextPhase?: Exclude<CoopPhase, 'lobby' | 'map'>;
      confirm?: boolean;
    },
  ): boolean {
    return this.send({ type: 'VOTE_NODE', nodeId, ...opts });
  }

  setPhaseReady(
    ready: boolean,
    opts?: { nextPhase?: CoopPhase; act?: number; floor?: number; force?: boolean },
  ): boolean {
    return this.send({ type: 'PHASE_READY', ready, ...opts });
  }

  cancelPreview(): boolean {
    return this.send({ type: 'CANCEL_PREVIEW' });
  }

  startFight(payload: Omit<Extract<CoopClientMessage, { type: 'START_FIGHT' }>, 'type'>): boolean {
    return this.send({ type: 'START_FIGHT', ...payload });
  }

  dealDamage(payload: Omit<Extract<CoopClientMessage, { type: 'DEAL_DAMAGE' }>, 'type'>): boolean {
    return this.send({ type: 'DEAL_DAMAGE', ...payload });
  }

  reportParry(payload: Omit<Extract<CoopClientMessage, { type: 'PARRY_REPORT' }>, 'type'>): boolean {
    return this.send({ type: 'PARRY_REPORT', ...payload });
  }

  reportBoardCounterStatus(hasCounter: boolean): boolean {
    return this.send({ type: 'BOARD_COUNTER_STATUS', hasCounter });
  }

  sendSynergyDelta(deltas: Partial<CoopSynergyCounters>): boolean {
    return this.send({ type: 'SYNERGY_DELTA', deltas });
  }

  updateHearts(hearts: number, opts?: { maxHearts?: number; combo?: number }): boolean {
    return this.send({ type: 'PLAYER_HEART_UPDATE', hearts, ...opts });
  }

  reportFightTimeout(): boolean {
    return this.send({ type: 'FIGHT_TIMEOUT' });
  }

  sendTimeDelta(deltaSec: number): boolean {
    if (!Number.isFinite(deltaSec) || deltaSec === 0) return false;
    return this.send({ type: 'TIME_DELTA', deltaSec });
  }

  syncPlayerState(
    build: CoopPlayerBuildState,
    opts?: { lockedNodeId?: string; lockedChallenges?: unknown },
  ): boolean {
    return this.send({
      type: 'SYNC_PLAYER_STATE',
      build,
      ...(opts?.lockedNodeId ? { lockedNodeId: opts.lockedNodeId, lockedChallenges: opts.lockedChallenges } : {}),
    });
  }

  submitFightBreakdown(fightId: string, breakdown: CoopPlayerDamageBreakdown): boolean {
    return this.send({ type: 'SUBMIT_FIGHT_BREAKDOWN', fightId, breakdown });
  }

  sendGift(
    kind: CoopGiftKind,
    opts?: { targetPlayerId?: string; shopGift?: CoopShopGiftPayload; label?: string },
  ): boolean {
    return this.send({ type: 'SEND_GIFT', kind, ...opts });
  }

  sendEmote(emote: CoopEmoteKind, text?: string): boolean {
    return this.send({ type: 'EMOTE', emote, text });
  }

  setPhase(
    phase: CoopPhase,
    opts?: { act?: number; floor?: number; currentNodeId?: string | null },
  ): boolean {
    return this.send({ type: 'SET_PHASE', phase, ...opts });
  }

  selectAdventureLevel(levelId: string, opts?: { openPreview?: boolean }): boolean {
    return this.send({
      type: 'SELECT_ADVENTURE_LEVEL',
      levelId,
      ...(typeof opts?.openPreview === 'boolean' ? { openPreview: opts.openPreview } : {}),
    });
  }

  reportMovesExhausted(movesUsed?: number): boolean {
    return this.send({
      type: 'PLAYER_MOVES_EXHAUSTED',
      ...(typeof movesUsed === 'number' && Number.isFinite(movesUsed) ? { movesUsed } : {}),
    });
  }

  returnToAdventureMap(): boolean {
    return this.send({ type: 'RETURN_TO_ADVENTURE_MAP' });
  }

  requestSnapshot(): boolean {
    return this.send({ type: 'REQUEST_SNAPSHOT' });
  }

  leaveLobby(): boolean {
    return this.send({ type: 'LEAVE_LOBBY' });
  }

  // -------------------------------------------------------------------------
  // Internal WebSocket & Lifecycle Plumbing
  // -------------------------------------------------------------------------

  private openSocket(isReconnect: boolean): void {
    if (this.disposed || !this.roomCode) return;

    this.teardownSocket(1000, 'reconnecting');
    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

    const url = buildCoopWsUrl(this.config, {
      code: this.roomCode,
      playerId: this.playerId,
      name: this.playerName,
      fighter: this.fighter,
      sessionToken: this.sessionToken ?? undefined,
    });

    let socket: CoopWebSocketLike;
    try {
      socket = new this.wsCtor(url);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to open WebSocket';
      this.setStatus('error', message);
      this.emitError('INTERNAL_ERROR', message);
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket || this.disposed) return;
      this.reconnectAttempts = 0;
      this.setStatus('connected');
      if (getIsAppActive()) {
        this.startHeartbeat();
      }
      // Send explicit JOIN so server refreshes fighter/name & returns authoritative SNAPSHOT
      this.send({
        type: 'JOIN',
        playerId: this.playerId,
        name: this.playerName,
        fighter: this.fighter,
        sessionToken: this.sessionToken ?? undefined,
        ...(this.roomMode ? { mode: this.roomMode } : {}),
      });
    };

    socket.onmessage = ev => {
      if (this.ws !== socket || this.disposed) return;
      if (ev.data === 'pong') return;
      const msg = parseServerMessage(ev.data);
      if (!msg) return;
      this.handleServerMessage(msg);
    };

    socket.onerror = () => {
      if (this.ws !== socket || this.disposed) return;
      // Close handler manages reconnects cleanly.
    };

    socket.onclose = ev => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.stopHeartbeat();

      if (this.disposed || this.intentionalClose) {
        this.setStatus('disconnected');
        return;
      }

      // Close codes 4000-4099 are permanent application rejections (e.g. room full).
      if (typeof ev?.code === 'number' && ev.code >= 4000 && ev.code < 4100) {
        this.setStatus('error', ev.reason || 'Room rejected connection');
        return;
      }

      if (!getIsAppActive()) {
        this.pendingReconnectOnResume = true;
        this.setStatus('reconnecting', 'Paused while app is in background');
        return;
      }

      this.scheduleReconnect();
    };
  }

  private handleServerMessage(msg: CoopServerMessage): void {
    if (msg.type === 'SNAPSHOT') {
      this.playerId = msg.yourPlayerId;
      this.sessionToken = msg.sessionToken;
      if (msg.snapshot.mode) {
        this.roomMode = msg.snapshot.mode;
      }
      const local = msg.snapshot.players.find(p => p.playerId === msg.yourPlayerId);
      if (local) {
        this.fighter = local.fighter;
        this.playerName = local.name;
      }
      this.applySnapshot(msg.snapshot);
    } else if (msg.type === 'ERROR') {
      this.emitError(msg.code, msg.message);
    } else if (this.snapshot) {
      // Incrementally patch cached snapshot so getters remain current between full SNAPSHOTs
      this.patchSnapshotFromEvent(msg);
    }

    this.messageListeners.forEach(fn => {
      try {
        fn(msg);
      } catch {
        /* isolate listener failures */
      }
    });
  }

  private applySnapshot(next: CoopRoomSnapshot): void {
    this.snapshot = next;
    this.snapshotListeners.forEach(fn => {
      try {
        fn(next);
      } catch {
        /* isolate listener failures */
      }
    });
  }

  private nextSeq(curSeq: number, incomingSeq: unknown): number {
    const safeCur = Number.isFinite(curSeq) && curSeq >= 0 ? curSeq : 0;
    const safeIncoming =
      typeof incomingSeq === 'number' && Number.isFinite(incomingSeq) && incomingSeq >= 0
        ? incomingSeq
        : safeCur;
    return Math.max(safeCur, safeIncoming);
  }

  private patchSnapshotFromEvent(msg: CoopServerMessage): void {
    if (!this.snapshot) return;
    const cur = this.snapshot;

    switch (msg.type) {
      case 'PLAYER_PRESENCE':
        this.applySnapshot({
          ...cur,
          players: Array.isArray(msg.players) ? msg.players : cur.players,
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'VOTE_UPDATED': {
        const mapVotes =
          msg.mapVotes && typeof msg.mapVotes === 'object' ? msg.mapVotes : cur.mapVotes;
        this.applySnapshot({
          ...cur,
          mapVotes,
          players: cur.players.map(p => ({
            ...p,
            votedNodeId: mapVotes[p.playerId] ?? null,
          })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      }
      case 'NODE_SELECTED':
        this.applySnapshot({
          ...cur,
          currentNodeId: msg.nodeId,
          phase: msg.nextPhase,
          mapVotes: {},
          phaseReady: {},
          fight: null,
          players: cur.players.map(p => ({ ...p, votedNodeId: null, phaseReady: false })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'PHASE_READY_UPDATED': {
        const phaseReady =
          msg.phaseReady && typeof msg.phaseReady === 'object' ? msg.phaseReady : cur.phaseReady;
        this.applySnapshot({
          ...cur,
          phaseReady,
          players: cur.players.map(p => ({
            ...p,
            phaseReady: Boolean(phaseReady[p.playerId]),
          })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      }
      case 'PHASE_ADVANCED': {
        const safeAct = Number.isFinite(msg.act) && msg.act >= 1 ? Math.round(msg.act) : cur.act;
        const safeFloor =
          Number.isFinite(msg.floor) && msg.floor >= 0 ? Math.round(msg.floor) : cur.floor;
        this.applySnapshot({
          ...cur,
          phase: msg.toPhase,
          act: safeAct,
          floor: safeFloor,
          currentNodeId: safeAct > cur.act ? null : cur.currentNodeId,
          phaseReady: {},
          fight: msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? cur.fight : null,
          players: cur.players.map(p => ({
            ...p,
            phaseReady: false,
            ...(msg.toPhase === 'map' || msg.toPhase === 'lobby'
              ? { spectatingFight: false, caged: false }
              : {}),
          })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      }
      case 'FIGHT_STARTED':
        if (
          msg.fight &&
          Number.isFinite(msg.fight.bossHp) &&
          msg.fight.bossHp >= 0 &&
          Number.isFinite(msg.fight.bossMaxHp) &&
          msg.fight.bossMaxHp > 0
        ) {
          const activeIds =
            Array.isArray(msg.fight.activeFighterIds) && msg.fight.activeFighterIds.length > 0
              ? new Set(msg.fight.activeFighterIds)
              : null;
          const isAdventureMode = cur.mode === 'adventure';
          this.applySnapshot({
            ...cur,
            phase: 'fight',
            ...(msg.fight.levelId ? { adventureLevelId: msg.fight.levelId } : {}),
            fight: msg.fight,
            players: cur.players.map(p => {
              const spectating = activeIds ? !activeIds.has(p.playerId) : false;
              return {
                ...p,
                phaseReady: false,
                votedNodeId: null,
                caged: false,
                rescueProgress: 0,
                combo: 0,
                ...(isAdventureMode ? { hearts: p.maxHearts, spectatingFight: spectating } : {}),
              };
            }),
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'BOSS_DAMAGED':
        if (cur.fight) {
          const safeAmount =
            typeof msg.amount === 'number' && Number.isFinite(msg.amount) && msg.amount >= 0
              ? msg.amount
              : 0;
          const safeBossMaxHp =
            typeof msg.bossMaxHp === 'number' && Number.isFinite(msg.bossMaxHp) && msg.bossMaxHp > 0
              ? msg.bossMaxHp
              : cur.fight.bossMaxHp;
          const safeBossHp =
            typeof msg.bossHp === 'number' && Number.isFinite(msg.bossHp) && msg.bossHp >= 0
              ? Math.min(safeBossMaxHp, msg.bossHp)
              : cur.fight.bossHp;
          const hasFromId = typeof msg.fromPlayerId === 'string' && msg.fromPlayerId.length > 0;
          const nextByPlayer = hasFromId
            ? {
                ...cur.fight.damageByPlayer,
                [msg.fromPlayerId]: (cur.fight.damageByPlayer[msg.fromPlayerId] ?? 0) + safeAmount,
              }
            : cur.fight.damageByPlayer;
          const nextSetsByPlayer = hasFromId
            ? {
                ...cur.fight.setsByPlayer,
                [msg.fromPlayerId]: (cur.fight.setsByPlayer[msg.fromPlayerId] ?? 0) + 1,
              }
            : cur.fight.setsByPlayer;
          const nextTimeline =
            safeAmount > 0
              ? [
                  ...(cur.fight.damageTimeline ?? [{ tMs: 0, byPlayer: {} }]),
                  { tMs: Math.max(0, Date.now() - cur.fight.startedAt), byPlayer: nextByPlayer },
                ]
              : cur.fight.damageTimeline;
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              bossHp: safeBossHp,
              bossMaxHp: safeBossMaxHp,
              damageByPlayer: nextByPlayer,
              ...(nextTimeline ? { damageTimeline: nextTimeline } : {}),
              setsByPlayer: nextSetsByPlayer,
            },
            players: cur.players.map(p =>
              p.playerId === msg.fromPlayerId &&
              typeof msg.combo === 'number' &&
              Number.isFinite(msg.combo) &&
              msg.combo >= 0
                ? { ...p, combo: msg.combo }
                : p,
            ),
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'PARRY_SYNC':
        if (cur.fight) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              parryPhase: msg.parryPhase,
              parryMsLeft:
                Number.isFinite(msg.parryMsLeft) && msg.parryMsLeft >= 0
                  ? msg.parryMsLeft
                  : cur.fight.parryMsLeft,
              parryDurationMs:
                Number.isFinite(msg.parryDurationMs) && msg.parryDurationMs >= 0
                  ? msg.parryDurationMs
                  : cur.fight.parryDurationMs,
              fairnessStalled: Boolean(msg.fairnessStalled),
              parryStallsUsed:
                Number.isFinite(msg.parryStallsUsed) && msg.parryStallsUsed >= 0
                  ? msg.parryStallsUsed
                  : cur.fight.parryStallsUsed,
              boardHasCounter:
                msg.boardHasCounter && typeof msg.boardHasCounter === 'object'
                  ? msg.boardHasCounter
                  : cur.fight.boardHasCounter,
              ...(msg.parryByPlayer ? { parryByPlayer: msg.parryByPlayer } : {}),
              totalParries:
                Number.isFinite(msg.totalParries) && msg.totalParries >= 0
                  ? msg.totalParries
                  : cur.fight.totalParries,
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'TIME_SYNC':
        if (cur.fight) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              timerRemainingMs:
                Number.isFinite(msg.timerRemainingMs) && msg.timerRemainingMs >= 0
                  ? msg.timerRemainingMs
                  : cur.fight.timerRemainingMs,
              timerSec:
                Number.isFinite(msg.timerSec) && msg.timerSec >= 0
                  ? msg.timerSec
                  : cur.fight.timerSec,
              timerUpdatedAt: Number.isFinite(msg.serverNow)
                ? msg.serverNow
                : cur.fight.timerUpdatedAt,
              serverNow: Number.isFinite(msg.serverNow) ? msg.serverNow : cur.fight.serverNow,
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'FIGHT_BREAKDOWN_UPDATED':
        if (cur.fight && cur.fight.fightId === msg.fightId) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              breakdownByPlayer: {
                ...(cur.fight.breakdownByPlayer ?? {}),
                [msg.playerId]: msg.breakdown,
              },
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'SYNERGY_SYNC':
        if (cur.fight) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              synergy: msg.synergy,
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'PLAYER_CAGED':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p =>
            p.playerId === msg.playerId
              ? {
                  ...p,
                  hearts: 0,
                  caged: true,
                  rescueProgress:
                    Number.isFinite(msg.rescueProgress) && msg.rescueProgress >= 0
                      ? msg.rescueProgress
                      : 0,
                  rescueNeeded:
                    Number.isFinite(msg.rescueNeeded) && msg.rescueNeeded >= 1
                      ? msg.rescueNeeded
                      : p.rescueNeeded,
                }
              : p,
          ),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'PLAYER_RESCUE_PROGRESS':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p =>
            p.playerId === msg.playerId
              ? {
                  ...p,
                  rescueProgress:
                    Number.isFinite(msg.rescueProgress) && msg.rescueProgress >= 0
                      ? msg.rescueProgress
                      : p.rescueProgress,
                  rescueNeeded:
                    Number.isFinite(msg.rescueNeeded) && msg.rescueNeeded >= 1
                      ? msg.rescueNeeded
                      : p.rescueNeeded,
                }
              : p,
          ),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'PLAYER_REVIVED':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p => {
            if (p.playerId !== msg.playerId) return p;
            const rawHearts =
              typeof msg.hearts === 'number' && Number.isFinite(msg.hearts) && msg.hearts >= 0
                ? msg.hearts
                : Math.max(1, Number.isFinite(p.hearts) ? p.hearts : 1);
            const safeMax = Number.isFinite(p.maxHearts) && p.maxHearts >= 1 ? p.maxHearts : rawHearts;
            return {
              ...p,
              caged: false,
              hearts: Math.min(safeMax, Math.max(0, Math.round(rawHearts))),
              rescueProgress: 0,
            };
          }),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'WAVE_ADVANCED':
        if (cur.fight) {
          const safeBossMaxHp =
            typeof msg.bossMaxHp === 'number' && Number.isFinite(msg.bossMaxHp) && msg.bossMaxHp > 0
              ? msg.bossMaxHp
              : cur.fight.bossMaxHp;
          const safeBossHp =
            typeof msg.bossHp === 'number' && Number.isFinite(msg.bossHp) && msg.bossHp >= 0
              ? Math.min(safeBossMaxHp, msg.bossHp)
              : safeBossMaxHp;
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              waveIndex:
                Number.isFinite(msg.waveIndex) && msg.waveIndex >= 0
                  ? Math.round(msg.waveIndex)
                  : cur.fight.waveIndex,
              totalWaves:
                Number.isFinite(msg.totalWaves) && msg.totalWaves >= 1
                  ? Math.round(msg.totalWaves)
                  : cur.fight.totalWaves,
              foeName:
                typeof msg.foeName === 'string' && msg.foeName ? msg.foeName : cur.fight.foeName,
              bossHp: safeBossHp,
              bossMaxHp: safeBossMaxHp,
              parryPhase: 'calm',
              parryByPlayer: {},
              boardHasCounter: {},
              fairnessStalled: false,
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'PLAYER_MOVES_EXHAUSTED_SYNC':
        if (cur.fight) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...cur.fight,
              movesExhaustedByPlayer:
                msg.movesExhaustedByPlayer && typeof msg.movesExhaustedByPlayer === 'object'
                  ? msg.movesExhaustedByPlayer
                  : {
                      ...(cur.fight.movesExhaustedByPlayer ?? {}),
                      [msg.playerId]: true,
                    },
            },
            seq: this.nextSeq(cur.seq, msg.seq),
          });
        }
        break;
      case 'ADVENTURE_LEVEL_SELECTED':
        this.applySnapshot({
          ...cur,
          adventureLevelId: msg.levelId,
          currentNodeId: msg.levelId,
          phase: msg.phase,
          phaseReady: {},
          fight: null,
          players: cur.players.map(p => ({
            ...p,
            phaseReady: false,
            spectatingFight: false,
          })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      case 'FIGHT_ENDED':
        this.applySnapshot({
          ...cur,
          phase: msg.nextPhase,
          fight:
            msg.fight && Number.isFinite(msg.fight.bossHp) && msg.fight.bossHp >= 0
              ? msg.fight
              : cur.fight,
          phaseReady: {},
          players: cur.players.map(p => ({ ...p, phaseReady: false, spectatingFight: false })),
          seq: this.nextSeq(cur.seq, msg.seq),
        });
        break;
      default:
        break;
    }
  }

  private handleAppActiveChange(active: boolean): void {
    if (this.disposed) return;

    if (!active) {
      // Immediately pause heartbeat interval & pending reconnect timers in background
      // so the battery watchdog records zero background intervals.
      this.stopHeartbeat();
      if (this.reconnectTimer !== null) {
        this.clearReconnectTimer();
        this.pendingReconnectOnResume = true;
      }
      return;
    }

    // Returned to foreground
    if (this.ws && this.ws.readyState === WS_OPEN) {
      this.startHeartbeat();
      this.requestSnapshot();
      return;
    }

    if (!this.intentionalClose && this.roomCode && this.pendingReconnectOnResume) {
      this.pendingReconnectOnResume = false;
      this.reconnectAttempts = 0;
      this.openSocket(true);
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (this.disposed || !getIsAppActive() || !this.ws || this.ws.readyState !== WS_OPEN) {
      return;
    }

    this.unregisterHeartbeat = registerInterval('CoopClient.heartbeat');
    this.heartbeatTimer = setInterval(() => {
      if (!getIsAppActive()) {
        this.stopHeartbeat();
        return;
      }
      if (!this.ws || this.ws.readyState !== WS_OPEN) {
        this.stopHeartbeat();
        return;
      }
      try {
        // Plain "ping" matches Cloudflare DO WebSocketRequestResponsePair("ping", "pong")
        this.ws.send('ping');
      } catch {
        this.stopHeartbeat();
      }
    }, this.heartbeatMs);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unregisterHeartbeat) {
      this.unregisterHeartbeat();
      this.unregisterHeartbeat = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.intentionalClose || !this.roomCode) return;

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.setStatus('error', 'Connection lost — unable to reconnect');
      this.emitError('INTERNAL_ERROR', 'Unable to reconnect to co-op room.');
      return;
    }

    this.reconnectAttempts += 1;
    const delay = Math.min(
      this.maxReconnectDelayMs,
      Math.round(this.baseReconnectDelayMs * Math.pow(1.8, this.reconnectAttempts - 1)),
    );

    this.setStatus('reconnecting', `Reconnecting (attempt ${this.reconnectAttempts})...`);
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed || this.intentionalClose) return;
      if (!getIsAppActive()) {
        this.pendingReconnectOnResume = true;
        return;
      }
      this.openSocket(true);
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private teardownSocket(code: number, reason: string): void {
    this.stopHeartbeat();
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    socket.onopen = null;
    socket.onmessage = null;
    socket.onclose = null;
    socket.onerror = null;
    try {
      socket.close(code, reason);
    } catch {
      /* ignore close failures on already-closed sockets */
    }
  }

  private setStatus(next: CoopConnectionStatus, detail?: string): void {
    if (this.status === next && detail === undefined) return;
    this.status = next;
    this.statusListeners.forEach(fn => {
      try {
        fn(next, detail);
      } catch {
        /* isolate listener failures */
      }
    });
  }

  private emitError(code: string, message: string): void {
    this.errorListeners.forEach(fn => {
      try {
        fn({ code, message });
      } catch {
        /* isolate listener failures */
      }
    });
  }
}
