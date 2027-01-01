/**
 * The line between this phone and the friends' room (web, Hermes, Jest).
 *
 * Phones change networks, sleep and go through tunnels, so a line is never trusted for long: it is pinged, checked the
 * moment the app or the network comes back, and opened again for as long as the app is open (`docs/plans/2027-01-01-friendly-coop-design.md`).
 * Goes through `appLifecycle` + `perfWatchdog`, so an app in the background keeps no timer running.
 */
import { getIsAppActive, subscribeAppActive, subscribeOnline } from '@/utils/appLifecycle';
import { toFriendlyError } from '@/utils/friendlyError';
import { registerInterval } from '@/utils/perfWatchdog';
import { buildCoopHttpUrl, buildCoopWsUrl, resolveCoopServerConfig, type CoopServerConfig } from './config';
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

export type CoopConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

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
  pongTimeoutMs?: number;
  maxReconnectAttempts?: number;
  baseReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  /** How long a line may take to open. */
  connectTimeoutMs?: number;
  /** How long a line has to answer when there is a reason to doubt it. */
  probeTimeoutMs?: number;
  WebSocketImpl?: CoopWebSocketCtor;
  fetchImpl?: typeof fetch;
}

export interface CoopCreateRoomResult extends CoopCreateRoomResponse {
  serverUrl: string;
}

const WS_OPEN = 1;
/** A room you never got into: after this many tries, say so. A room you were in is never given up. */
const FIRST_JOIN_TRIES = 4;
/** Nothing heard for this long: the next thing you do checks the line too. */
const SILENCE_MS = 4_000;
const CREATE_TRIES = 3;
const CREATE_TIMEOUT_MS = 8_000;
const CREATE_RETRY_MS = 500;
const safeNonNeg = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
const safePos = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback;
const safeMin = (v: unknown, min: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min ? v : fallback;

function notifyAll<Args extends unknown[]>(set: ReadonlySet<(...args: Args) => void>, ...args: Args): void {
  set.forEach(fn => {
    try { fn(...args); } catch { /* isolate listener failures */ }
  });
}

function generatePlayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `p_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `p_${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 10)}`;
}

function defaultWebSocketCtor(): CoopWebSocketCtor {
  if (typeof WebSocket === 'undefined') throw new Error('Live co-op connections are unavailable right now.');
  return WebSocket as unknown as CoopWebSocketCtor;
}

function defaultFetch(): typeof fetch {
  if (typeof fetch === 'undefined') throw new Error('Co-op connection is unavailable right now.');
  return fetch;
}

/** One try at making a room. Anything a second try could fix is thrown with `again`. */
async function requestRoom(config: CoopServerConfig, fetchFn: typeof fetch, mode: CoopRoomMode | undefined, timeoutMs: number): Promise<CoopCreateRoomResult> {
  const again = (err: unknown) => Object.assign(err instanceof Error ? err : new Error(String(err)), { again: true });
  const stop = typeof AbortController === 'undefined' ? null : new AbortController();
  const timer = stop ? setTimeout(() => stop.abort(), timeoutMs) : null;
  try {
    let res: Response;
    try {
      res = await fetchFn(buildCoopHttpUrl(config, '/room'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(mode ? { body: JSON.stringify({ mode }) } : {}),
        ...(stop ? { signal: stop.signal } : {}),
      });
    } catch (err) { throw again(err); }
    if (!res.ok) {
      let serverErr: string | undefined;
      try {
        const body = (await res.json()) as { error?: unknown };
        if (typeof body?.error === 'string' && body.error.trim()) serverErr = body.error.trim();
      } catch { /* ignore */ }
      const err = new Error(toFriendlyError(serverErr ?? `HTTP ${res.status}`, CANT_CREATE));
      throw res.status >= 500 ? again(err) : err;
    }
    const parsed = parseCreateRoomResponse(await res.json());
    if (!parsed) throw new Error(CANT_CREATE);
    return { ...parsed, serverUrl: config.httpBaseUrl };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const NO_CONNECTION = 'No connection. Check your internet and try again.';
const CANT_JOIN = 'We could not join that team. Ask your friend for a new code.';
const CANT_CREATE = 'That did not work. Please try again.';

export async function createCoopRoom(options?: {
  serverUrl?: string;
  mode?: CoopRoomMode;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
}): Promise<CoopCreateRoomResult> {
  const config = resolveCoopServerConfig({ explicitServerUrl: options?.serverUrl });
  const fetchFn = options?.fetchImpl ?? defaultFetch();
  for (let attempt = 1; ; attempt++) {
    try {
      return await requestRoom(config, fetchFn, options?.mode, CREATE_TIMEOUT_MS);
    } catch (err) {
      if (attempt >= CREATE_TRIES || !(err as { again?: boolean }).again) throw err;
      await new Promise<void>(resolve => { setTimeout(resolve, (options?.retryDelayMs ?? CREATE_RETRY_MS) * attempt); });
    }
  }
}

export class CoopClient {
  private readonly config: CoopServerConfig;
  private readonly wsCtor: CoopWebSocketCtor;
  private readonly fetchFn: typeof fetch;
  private readonly heartbeatMs: number;
  private readonly pongTimeoutMs: number;
  private readonly maxReconnectAttempts: number;
  private readonly baseReconnectDelayMs: number;
  private readonly maxReconnectDelayMs: number;
  private readonly connectTimeoutMs: number;
  private readonly probeTimeoutMs: number;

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
  private receivedKickError = false;
  private receivedRoomNotFoundError = false;
  private receivedTerminalServerError: string | null = null;
  private joinOnly = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingReconnectOnResume = false;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private awaitingPong = false;
  private lastHeardAt = 0;
  private unregisterHeartbeat: (() => void) | null = null;
  private unsubLifecycle: (() => void) | null = null;
  private unsubOnline: (() => void) | null = null;

  private readonly snapshotListeners = new Set<(snapshot: CoopRoomSnapshot) => void>();
  private readonly messageListeners = new Set<(msg: CoopServerMessage) => void>();
  private readonly statusListeners = new Set<(status: CoopConnectionStatus, detail?: string) => void>();
  private readonly errorListeners = new Set<(err: { code: string; message: string }) => void>();

  constructor(options: CoopClientOptions = {}) {
    this.config = resolveCoopServerConfig({ explicitServerUrl: options.serverUrl });
    this.wsCtor = options.WebSocketImpl ?? defaultWebSocketCtor();
    this.fetchFn = options.fetchImpl ?? defaultFetch();
    this.heartbeatMs = Math.max(1000, options.heartbeatMs ?? 10_000);
    this.pongTimeoutMs = Math.max(500, Math.min(this.heartbeatMs - 250, options.pongTimeoutMs ?? Math.min(4_000, Math.floor(this.heartbeatMs * 0.5))));
    this.maxReconnectAttempts = options.maxReconnectAttempts ?? Infinity;
    this.baseReconnectDelayMs = options.baseReconnectDelayMs ?? 400;
    this.maxReconnectDelayMs = options.maxReconnectDelayMs ?? 5_000;
    this.connectTimeoutMs = options.connectTimeoutMs ?? 8_000;
    this.probeTimeoutMs = Math.min(this.pongTimeoutMs, options.probeTimeoutMs ?? 3_000);
    this.playerId = options.playerId?.trim() || generatePlayerId();
    this.playerName = options.name?.trim() || 'Climber';
    this.fighter = options.fighter;
    this.roomMode = options.mode;
    this.unsubLifecycle = subscribeAppActive(active => this.handleAppActiveChange(active));
    this.unsubOnline = subscribeOnline(online => this.handleOnlineChange(online));
  }

  getServerConfig(): CoopServerConfig { return this.config; }
  getStatus(): CoopConnectionStatus { return this.status; }
  getSnapshot(): CoopRoomSnapshot | null { return this.snapshot; }
  getPlayerId(): string { return this.playerId; }
  getRoomCode(): string | null { return this.roomCode; }
  getSessionToken(): string | null { return this.sessionToken; }
  getLocalPlayer(): CoopPlayerInfo | null { return this.snapshot?.players.find(p => p.playerId === this.playerId) ?? null; }
  getAllyPlayer(): CoopPlayerInfo | null { return this.snapshot?.players.find(p => p.playerId !== this.playerId) ?? null; }

  onSnapshot(listener: (snapshot: CoopRoomSnapshot) => void): () => void {
    this.snapshotListeners.add(listener);
    if (this.snapshot) {
      try { listener(this.snapshot); } catch { /* isolate */ }
    }
    return () => { this.snapshotListeners.delete(listener); };
  }

  onMessage(listener: (msg: CoopServerMessage) => void): () => void {
    this.messageListeners.add(listener);
    return () => { this.messageListeners.delete(listener); };
  }

  onStatusChange(listener: (status: CoopConnectionStatus, detail?: string) => void): () => void {
    this.statusListeners.add(listener);
    return () => { this.statusListeners.delete(listener); };
  }

  onError(listener: (err: { code: string; message: string }) => void): () => void {
    this.errorListeners.add(listener);
    return () => { this.errorListeners.delete(listener); };
  }

  async createRoom(opts?: { mode?: CoopRoomMode }): Promise<CoopCreateRoomResult> {
    if (this.disposed) throw new Error(CANT_CREATE);
    return createCoopRoom({ serverUrl: this.config.httpBaseUrl, mode: opts?.mode ?? this.roomMode, fetchImpl: this.fetchFn });
  }

  async createAndJoin(opts?: { name?: string; fighter?: CoopFighterName; mode?: CoopRoomMode }): Promise<CoopCreateRoomResult> {
    if (this.disposed) throw new Error(CANT_CREATE);
    const mode = opts?.mode ?? this.roomMode;
    const created = await this.createRoom({ mode });
    this.connect(created.code, { ...opts, mode, joinOnly: false });
    return created;
  }

  connect(
    code: string,
    opts?: { playerId?: string; name?: string; fighter?: CoopFighterName; sessionToken?: string; mode?: CoopRoomMode; joinOnly?: boolean },
  ): void {
    if (this.disposed) return;
    const normalized = normalizeRoomCode(code);
    if (!normalized) {
      this.intentionalClose = true;
      this.pendingReconnectOnResume = false;
      this.clearReconnectTimer();
      this.teardownSocket(1000, 'invalid_room_code');
      this.setStatus('error', 'A code has 4 letters or numbers.');
      this.emitError('ROOM_NOT_FOUND', 'A code has 4 letters or numbers.');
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
    this.joinOnly = Boolean(opts?.joinOnly);
    this.intentionalClose = false;
    this.pendingReconnectOnResume = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.openSocket(false);
  }

  reconnectNow(): void {
    if (this.disposed || !this.roomCode) return;
    if (this.ws && this.ws.readyState === WS_OPEN) {
      this.requestSnapshot();
      this.ping(this.probeTimeoutMs);
      return;
    }
    this.intentionalClose = false;
    this.pendingReconnectOnResume = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.openSocket(true);
  }

  disconnect(): void {
    this.intentionalClose = true;
    this.pendingReconnectOnResume = false;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    this.teardownSocket(1000, 'client_disconnect');
    this.setStatus('disconnected');
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disconnect();
    this.unsubLifecycle?.();
    this.unsubLifecycle = null;
    this.unsubOnline?.();
    this.unsubOnline = null;
    this.snapshotListeners.clear();
    this.messageListeners.clear();
    this.statusListeners.clear();
    this.errorListeners.clear();
  }

  send(msg: CoopClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WS_OPEN) return false;
    try { this.ws.send(JSON.stringify(msg)); } catch { return false; }
    // A line can be dead and still say that it is open: you act after a silence, so it is asked.
    if (Date.now() - this.lastHeardAt > SILENCE_MS) this.ping(this.probeTimeoutMs);
    return true;
  }

  updateLobby(patch: Omit<Extract<CoopClientMessage, { type: 'UPDATE_LOBBY' }>, 'type'>): boolean {
    if (patch.fighter) this.fighter = patch.fighter;
    if (patch.name) this.playerName = patch.name;
    return this.send({ type: 'UPDATE_LOBBY', ...patch });
  }
  startClimb(opts?: Omit<Extract<CoopClientMessage, { type: 'START_CLIMB' }>, 'type'>): boolean { return this.send({ type: 'START_CLIMB', ...opts }); }
  voteNode(nodeId: string | null, opts?: { nodeKind?: CoopNodeKind; nextPhase?: Exclude<CoopPhase, 'lobby' | 'map'>; confirm?: boolean }): boolean {
    return this.send({ type: 'VOTE_NODE', nodeId, ...opts });
  }
  setPhaseReady(ready: boolean, opts?: { nextPhase?: CoopPhase; act?: number; floor?: number; force?: boolean }): boolean {
    return this.send({ type: 'PHASE_READY', ready, ...opts });
  }
  cancelPreview(): boolean { return this.send({ type: 'CANCEL_PREVIEW' }); }
  startFight(payload: Omit<Extract<CoopClientMessage, { type: 'START_FIGHT' }>, 'type'>): boolean { return this.send({ type: 'START_FIGHT', ...payload }); }
  dealDamage(payload: Omit<Extract<CoopClientMessage, { type: 'DEAL_DAMAGE' }>, 'type'>): boolean { return this.send({ type: 'DEAL_DAMAGE', ...payload }); }
  reportParry(payload: Omit<Extract<CoopClientMessage, { type: 'PARRY_REPORT' }>, 'type'>): boolean { return this.send({ type: 'PARRY_REPORT', ...payload }); }
  reportBoardCounterStatus(hasCounter: boolean): boolean { return this.send({ type: 'BOARD_COUNTER_STATUS', hasCounter }); }
  sendSynergyDelta(deltas: Partial<CoopSynergyCounters>): boolean { return this.send({ type: 'SYNERGY_DELTA', deltas }); }
  updateHearts(hearts: number, opts?: { maxHearts?: number; combo?: number }): boolean { return this.send({ type: 'PLAYER_HEART_UPDATE', hearts, ...opts }); }
  reportFightTimeout(): boolean { return this.send({ type: 'FIGHT_TIMEOUT' }); }
  sendTimeDelta(deltaSec: number): boolean { return Number.isFinite(deltaSec) && deltaSec !== 0 ? this.send({ type: 'TIME_DELTA', deltaSec }) : false; }
  syncPlayerState(build: CoopPlayerBuildState, opts?: { lockedNodeId?: string; lockedChallenges?: unknown }): boolean {
    return this.send({ type: 'SYNC_PLAYER_STATE', build, ...(opts?.lockedNodeId ? { lockedNodeId: opts.lockedNodeId, lockedChallenges: opts.lockedChallenges } : {}) });
  }
  submitFightBreakdown(fightId: string, breakdown: CoopPlayerDamageBreakdown): boolean {
    return this.send({ type: 'SUBMIT_FIGHT_BREAKDOWN', fightId, breakdown });
  }
  sendGift(kind: CoopGiftKind, opts?: { targetPlayerId?: string; shopGift?: CoopShopGiftPayload; label?: string }): boolean {
    return this.send({ type: 'SEND_GIFT', kind, ...opts });
  }
  sendEmote(emote: CoopEmoteKind, text?: string): boolean { return this.send({ type: 'EMOTE', emote, text }); }
  setPhase(phase: CoopPhase, opts?: { act?: number; floor?: number; currentNodeId?: string | null }): boolean {
    return this.send({ type: 'SET_PHASE', phase, ...opts });
  }
  selectAdventureLevel(levelId: string, opts?: { openPreview?: boolean }): boolean {
    return this.send({ type: 'SELECT_ADVENTURE_LEVEL', levelId, ...(typeof opts?.openPreview === 'boolean' ? { openPreview: opts.openPreview } : {}) });
  }
  reportMovesExhausted(movesUsed?: number): boolean {
    return this.send({ type: 'PLAYER_MOVES_EXHAUSTED', ...(typeof movesUsed === 'number' && Number.isFinite(movesUsed) ? { movesUsed } : {}) });
  }
  returnToAdventureMap(): boolean { return this.send({ type: 'RETURN_TO_ADVENTURE_MAP' }); }
  leaveFight(): boolean { return this.send({ type: 'LEAVE_FIGHT' }); }
  requestSnapshot(): boolean { return this.send({ type: 'REQUEST_SNAPSHOT' }); }
  kickPlayer(targetPlayerId: string): boolean { return this.send({ type: 'KICK_PLAYER', targetPlayerId }); }
  leaveLobby(): boolean { return this.send({ type: 'LEAVE_LOBBY' }); }

  private openSocket(isReconnect: boolean): void {
    if (this.disposed || !this.roomCode) return;
    this.receivedKickError = false;
    this.receivedRoomNotFoundError = false;
    this.receivedTerminalServerError = null;
    this.teardownSocket(1000, 'reconnecting');
    this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

    const url = buildCoopWsUrl(this.config, {
      code: this.roomCode,
      playerId: this.playerId,
      name: this.playerName,
      fighter: this.fighter,
      sessionToken: this.sessionToken ?? undefined,
      mode: this.roomMode,
      joinOnly: this.joinOnly,
    });

    let socket: CoopWebSocketLike;
    try {
      socket = new this.wsCtor(url);
    } catch (err) {
      this.emitError('INTERNAL_ERROR', toFriendlyError(err, 'No connection. Check your internet.'));
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      if (this.ws === socket && socket.readyState !== WS_OPEN) this.lineIsDead('connect_timeout');
    }, this.connectTimeoutMs);
    socket.onopen = () => {
      if (this.ws !== socket || this.disposed) return;
      this.clearConnectTimer();
      this.lastHeardAt = Date.now();
      this.setStatus('connected');
      if (getIsAppActive()) this.startHeartbeat();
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
      this.lastHeardAt = Date.now();
      this.clearPongWatchdog();
      if (ev.data === 'pong') return;
      const msg = parseServerMessage(ev.data);
      if (msg) this.handleServerMessage(msg);
    };

    socket.onerror = () => {};

    socket.onclose = ev => {
      if (this.ws !== socket) return;
      this.ws = null;
      this.clearConnectTimer();
      this.stopHeartbeat();
      if (this.disposed || this.intentionalClose) { this.setStatus('disconnected'); return; }
      if (ev?.code === 4004 || ev?.reason === 'KICKED_BY_HOST') {
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
        if (!this.receivedKickError) {
          this.receivedKickError = true;
          this.emitError('KICKED_BY_HOST', 'You were taken off the team.');
        }
        this.setStatus('disconnected', 'You were taken off the team.');
        return;
      }
      if (ev?.code === 4005 || ev?.reason === 'ROOM_NOT_FOUND') {
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
        const friendlyReason = this.roomCode
          ? `There is no team with the code ${this.roomCode}. Ask your friend for a new one.`
          : 'There is no team with that code. Ask your friend for a new one.';
        if (!this.receivedRoomNotFoundError) {
          this.receivedRoomNotFoundError = true;
          this.emitError('ROOM_NOT_FOUND', friendlyReason);
        }
        this.setStatus('error', friendlyReason);
        return;
      }
      if (ev?.code === 4000 || ev?.reason === 'replaced_by_reconnect') {
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
        this.emitError('OPEN_ELSEWHERE', 'You are playing this climb in another window.');
        this.setStatus('disconnected');
        return;
      }
      if (typeof ev?.code === 'number' && ev.code >= 4000 && ev.code < 4100) {
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
        const friendlyReason = this.receivedTerminalServerError
          ? this.receivedTerminalServerError
          : ev.reason === 'ROOM_FULL'
            ? 'This team is full. 8 friends can play together.'
            : ev.reason === 'CLIMB_IN_PROGRESS'
              ? 'Your friends have already started. Join them for the next climb!'
              : ev.code === 4007 || ev.reason === 'WRONG_MODE'
                ? 'That code is from an older game. Ask your friend for a new one.'
                : ev.code === 4006 || ev.reason === 'UNAUTHORIZED_RECONNECT'
                  ? 'Your friends have already started. Join them for the next climb!'
                  : toFriendlyError(ev.reason, CANT_JOIN);
        this.setStatus('error', friendlyReason);
        return;
      }
      if (!getIsAppActive()) {
        this.pendingReconnectOnResume = true;
        this.setStatus('reconnecting');
        return;
      }
      this.scheduleReconnect();
    };
  }

  private handleServerMessage(msg: CoopServerMessage): void {
    if (msg.type === 'SNAPSHOT') {
      this.playerId = msg.yourPlayerId;
      this.sessionToken = msg.sessionToken;
      this.reconnectAttempts = 0;
      if (msg.snapshot.mode) this.roomMode = msg.snapshot.mode;
      const local = msg.snapshot.players.find(p => p.playerId === msg.yourPlayerId);
      if (local) { this.fighter = local.fighter; this.playerName = local.name; }
      this.applySnapshot(msg.snapshot);
    } else if (msg.type === 'ERROR') {
      const friendlyMsg = toFriendlyError(msg.message);
      if (msg.code === 'KICKED_BY_HOST') {
        this.receivedKickError = true;
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
      } else if (msg.code === 'ROOM_NOT_FOUND') {
        this.receivedRoomNotFoundError = true;
        this.intentionalClose = true;
        this.pendingReconnectOnResume = false;
        this.clearReconnectTimer();
      } else if (!this.snapshot && (msg.code === 'ROOM_FULL' || msg.code === 'INVALID_PHASE' || msg.code === 'INVALID_MESSAGE')) {
        this.receivedTerminalServerError = friendlyMsg;
      }
      this.emitError(msg.code, friendlyMsg);
    } else if (this.snapshot) {
      this.patchSnapshotFromEvent(msg);
    }
    notifyAll(this.messageListeners, msg);
  }

  private applySnapshot(next: CoopRoomSnapshot): void {
    this.snapshot = next;
    notifyAll(this.snapshotListeners, next);
  }

  private nextSeq(curSeq: number, incomingSeq: unknown): number {
    const safeCur = safeNonNeg(curSeq, 0);
    return Math.max(safeCur, safeNonNeg(incomingSeq, safeCur));
  }

  private patchSnapshotFromEvent(msg: CoopServerMessage): void {
    if (!this.snapshot) return;
    const cur = this.snapshot;
    const seq = 'seq' in msg ? this.nextSeq(cur.seq, msg.seq) : cur.seq;
    const f = cur.fight;

    switch (msg.type) {
      case 'PLAYER_PRESENCE':
        this.applySnapshot({ ...cur, players: Array.isArray(msg.players) ? msg.players : cur.players, seq });
        break;
      case 'VOTE_UPDATED': {
        const mapVotes = msg.mapVotes && typeof msg.mapVotes === 'object' ? msg.mapVotes : cur.mapVotes;
        this.applySnapshot({ ...cur, mapVotes, players: cur.players.map(p => ({ ...p, votedNodeId: mapVotes[p.playerId] ?? null })), seq });
        break;
      }
      case 'NODE_SELECTED':
        this.applySnapshot({
          ...cur, currentNodeId: msg.nodeId, phase: msg.nextPhase, mapVotes: {}, phaseReady: {}, fight: null,
          players: cur.players.map(p => ({ ...p, votedNodeId: null, phaseReady: false })), seq,
        });
        break;
      case 'PHASE_READY_UPDATED': {
        const phaseReady = msg.phaseReady && typeof msg.phaseReady === 'object' ? msg.phaseReady : cur.phaseReady;
        this.applySnapshot({ ...cur, phaseReady, players: cur.players.map(p => ({ ...p, phaseReady: Boolean(phaseReady[p.playerId]) })), seq });
        break;
      }
      case 'PHASE_ADVANCED': {
        const act = Math.round(safeMin(msg.act, 1, cur.act));
        const floor = Math.round(safeNonNeg(msg.floor, cur.floor));
        const resetFlags = msg.toPhase === 'map' || msg.toPhase === 'lobby';
        this.applySnapshot({
          ...cur, phase: msg.toPhase, act, floor,
          currentNodeId: act > cur.act ? null : cur.currentNodeId,
          phaseReady: {},
          fight: msg.toPhase === 'victory' || msg.toPhase === 'defeat' ? f : null,
          players: cur.players.map(p => ({ ...p, phaseReady: false, ...(resetFlags ? { spectatingFight: false, caged: false } : {}) })),
          seq,
        });
        break;
      }
      case 'FIGHT_STARTED':
        if (msg.fight && Number.isFinite(msg.fight.bossHp) && msg.fight.bossHp >= 0 && Number.isFinite(msg.fight.bossMaxHp) && msg.fight.bossMaxHp > 0) {
          const activeIds = msg.fight.activeFighterIds?.length ? new Set(msg.fight.activeFighterIds) : null;
          const isAdv = cur.mode === 'adventure';
          this.applySnapshot({
            ...cur, phase: 'fight',
            ...(msg.fight.levelId ? { adventureLevelId: msg.fight.levelId } : {}),
            fight: msg.fight,
            players: cur.players.map(p => ({
              ...p, phaseReady: false, votedNodeId: null, caged: false, rescueProgress: 0, combo: 0,
              ...(isAdv ? { hearts: p.maxHearts, spectatingFight: activeIds ? !activeIds.has(p.playerId) : false } : {}),
            })),
            seq,
          });
        }
        break;
      case 'BOSS_DAMAGED':
        if (f) {
          const amt = safeNonNeg(msg.amount, 0);
          const bossMaxHp = safePos(msg.bossMaxHp, f.bossMaxHp);
          const bossHp = Math.min(bossMaxHp, safeNonNeg(msg.bossHp, f.bossHp));
          const hasFrom = typeof msg.fromPlayerId === 'string' && msg.fromPlayerId.length > 0;
          const damageByPlayer = hasFrom
            ? { ...f.damageByPlayer, [msg.fromPlayerId]: (f.damageByPlayer[msg.fromPlayerId] ?? 0) + amt }
            : f.damageByPlayer;
          const setsByPlayer = hasFrom
            ? { ...f.setsByPlayer, [msg.fromPlayerId]: (f.setsByPlayer[msg.fromPlayerId] ?? 0) + 1 }
            : f.setsByPlayer;
          const damageTimeline = amt > 0
            ? [...(f.damageTimeline ?? [{ tMs: 0, byPlayer: {} }]), { tMs: Math.max(0, Date.now() - f.startedAt), byPlayer: damageByPlayer }]
            : f.damageTimeline;
          this.applySnapshot({
            ...cur,
            fight: { ...f, bossHp, bossMaxHp, damageByPlayer, setsByPlayer, ...(damageTimeline ? { damageTimeline } : {}) },
            players: cur.players.map(p =>
              p.playerId === msg.fromPlayerId && typeof msg.combo === 'number' && Number.isFinite(msg.combo) && msg.combo >= 0
                ? { ...p, combo: msg.combo }
                : p,
            ),
            seq,
          });
        }
        break;
      case 'PARRY_SYNC':
        if (f) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...f,
              parryPhase: msg.parryPhase,
              parryMsLeft: safeNonNeg(msg.parryMsLeft, f.parryMsLeft),
              parryDurationMs: safeNonNeg(msg.parryDurationMs, f.parryDurationMs),
              fairnessStalled: Boolean(msg.fairnessStalled),
              parryStallsUsed: safeNonNeg(msg.parryStallsUsed, f.parryStallsUsed),
              boardHasCounter: msg.boardHasCounter && typeof msg.boardHasCounter === 'object' ? msg.boardHasCounter : f.boardHasCounter,
              ...(msg.parryByPlayer ? { parryByPlayer: msg.parryByPlayer } : {}),
              totalParries: safeNonNeg(msg.totalParries, f.totalParries),
            },
            seq,
          });
        }
        break;
      case 'TIME_SYNC':
        if (f) {
          const serverNow = Number.isFinite(msg.serverNow) ? msg.serverNow : f.serverNow;
          this.applySnapshot({
            ...cur,
            fight: {
              ...f,
              timerRemainingMs:
                Number.isFinite(msg.timerRemainingMs) && msg.timerRemainingMs >= 0
                  ? msg.timerRemainingMs
                  : f.timerRemainingMs,
              timerSec: safeNonNeg(msg.timerSec, f.timerSec),
              timerUpdatedAt: Number.isFinite(msg.serverNow) ? msg.serverNow : f.timerUpdatedAt,
              serverNow,
            },
            seq,
          });
        }
        break;
      case 'FIGHT_BREAKDOWN_UPDATED':
        if (f && f.fightId === msg.fightId) {
          this.applySnapshot({
            ...cur,
            fight: { ...f, breakdownByPlayer: { ...(f.breakdownByPlayer ?? {}), [msg.playerId]: msg.breakdown } },
            seq,
          });
        }
        break;
      case 'SYNERGY_SYNC':
        if (f) this.applySnapshot({ ...cur, fight: { ...f, synergy: msg.synergy }, seq });
        break;
      case 'PLAYER_CAGED':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p =>
            p.playerId === msg.playerId
              ? { ...p, hearts: 0, caged: true, rescueProgress: safeNonNeg(msg.rescueProgress, 0), rescueNeeded: safeMin(msg.rescueNeeded, 1, p.rescueNeeded) }
              : p,
          ),
          seq,
        });
        break;
      case 'PLAYER_RESCUE_PROGRESS':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p =>
            p.playerId === msg.playerId
              ? { ...p, rescueProgress: safeNonNeg(msg.rescueProgress, p.rescueProgress), rescueNeeded: safeMin(msg.rescueNeeded, 1, p.rescueNeeded) }
              : p,
          ),
          seq,
        });
        break;
      case 'PLAYER_REVIVED':
        this.applySnapshot({
          ...cur,
          players: cur.players.map(p => {
            if (p.playerId !== msg.playerId) return p;
            const rawH = safeNonNeg(msg.hearts, Math.max(1, safeNonNeg(p.hearts, 1)));
            const maxH = safeMin(p.maxHearts, 1, rawH);
            return { ...p, caged: false, hearts: Math.min(maxH, Math.max(0, Math.round(rawH))), rescueProgress: 0 };
          }),
          seq,
        });
        break;
      case 'WAVE_ADVANCED':
        if (f) {
          const bossMaxHp = safePos(msg.bossMaxHp, f.bossMaxHp);
          this.applySnapshot({
            ...cur,
            fight: {
              ...f,
              waveIndex: Math.round(safeNonNeg(msg.waveIndex, f.waveIndex)),
              totalWaves: Math.round(safeMin(msg.totalWaves, 1, f.totalWaves)),
              foeName: typeof msg.foeName === 'string' && msg.foeName ? msg.foeName : f.foeName,
              bossHp: Math.min(bossMaxHp, safeNonNeg(msg.bossHp, bossMaxHp)),
              bossMaxHp,
              parryPhase: 'calm',
              parryByPlayer: {},
              boardHasCounter: {},
              fairnessStalled: false,
            },
            seq,
          });
        }
        break;
      case 'PLAYER_MOVES_EXHAUSTED_SYNC':
        if (f) {
          this.applySnapshot({
            ...cur,
            fight: {
              ...f,
              movesExhaustedByPlayer:
                msg.movesExhaustedByPlayer && typeof msg.movesExhaustedByPlayer === 'object'
                  ? msg.movesExhaustedByPlayer
                  : { ...(f.movesExhaustedByPlayer ?? {}), [msg.playerId]: true },
            },
            seq,
          });
        }
        break;
      case 'ADVENTURE_LEVEL_SELECTED':
        this.applySnapshot({
          ...cur, adventureLevelId: msg.levelId, currentNodeId: msg.levelId, phase: msg.phase,
          phaseReady: {}, fight: null,
          players: cur.players.map(p => ({ ...p, phaseReady: false, spectatingFight: false })), seq,
        });
        break;
      case 'FIGHT_ENDED':
        this.applySnapshot({
          ...cur, phase: msg.nextPhase,
          fight: msg.fight && Number.isFinite(msg.fight.bossHp) && msg.fight.bossHp >= 0 ? msg.fight : f,
          phaseReady: {},
          players: cur.players.map(p => ({ ...p, phaseReady: false, spectatingFight: false })), seq,
        });
        break;
      default:
        break;
    }
  }

  private handleAppActiveChange(active: boolean): void {
    if (this.disposed) return;
    if (!active) {
      this.stopHeartbeat();
      if (this.reconnectTimer !== null) {
        this.clearReconnectTimer();
        this.pendingReconnectOnResume = true;
      }
      return;
    }
    if (this.ws && this.ws.readyState === WS_OPEN) {
      this.startHeartbeat();
      this.requestSnapshot();
      // A phone that slept often has a line that only looks open.
      this.ping(this.probeTimeoutMs);
      return;
    }
    if (!this.intentionalClose && this.roomCode && this.pendingReconnectOnResume) {
      this.pendingReconnectOnResume = false;
      this.reconnectAttempts = 0;
      this.openSocket(true);
    }
  }

  private handleOnlineChange(online: boolean): void {
    if (this.disposed || this.intentionalClose || !this.roomCode || !getIsAppActive()) return;
    if (this.ws && this.ws.readyState === WS_OPEN) { this.ping(this.probeTimeoutMs); return; }
    if (!online) return;
    this.clearReconnectTimer();
    this.reconnectAttempts = 0;
    this.openSocket(true);
  }

  /** Ask the line whether it is alive. No answer in time: open a new one. */
  private ping(timeoutMs: number): void {
    const socket = this.ws;
    if (this.disposed || this.awaitingPong || !socket || socket.readyState !== WS_OPEN) return;
    this.awaitingPong = true;
    this.clearPongTimerOnly();
    this.pongTimeoutTimer = setTimeout(() => {
      this.pongTimeoutTimer = null;
      if (this.disposed || this.intentionalClose || !this.awaitingPong || this.ws !== socket) return;
      this.lineIsDead('heartbeat_timeout');
    }, timeoutMs);
    try { socket.send('ping'); } catch { this.lineIsDead('heartbeat_send_failed'); }
  }

  private lineIsDead(reason: string): void {
    this.teardownSocket(4008, reason);
    if (!getIsAppActive()) {
      this.pendingReconnectOnResume = true;
      this.setStatus('reconnecting');
      return;
    }
    this.scheduleReconnect();
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    if (this.disposed || !getIsAppActive() || !this.ws || this.ws.readyState !== WS_OPEN) return;
    this.unregisterHeartbeat = registerInterval('CoopClient.heartbeat');
    this.heartbeatTimer = setInterval(() => {
      if (!getIsAppActive() || !this.ws || this.ws.readyState !== WS_OPEN) { this.stopHeartbeat(); return; }
      this.ping(this.pongTimeoutMs);
    }, this.heartbeatMs);
  }

  private clearPongTimerOnly(): void {
    if (this.pongTimeoutTimer !== null) { clearTimeout(this.pongTimeoutTimer); this.pongTimeoutTimer = null; }
  }

  private clearPongWatchdog(): void {
    this.awaitingPong = false;
    this.clearPongTimerOnly();
  }

  private stopHeartbeat(): void {
    this.clearPongWatchdog();
    if (this.heartbeatTimer !== null) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
    if (this.unregisterHeartbeat) { this.unregisterHeartbeat(); this.unregisterHeartbeat = null; }
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.intentionalClose || !this.roomCode) return;
    const tries = this.snapshot ? this.maxReconnectAttempts : Math.min(FIRST_JOIN_TRIES, this.maxReconnectAttempts);
    if (this.reconnectAttempts >= tries) {
      this.setStatus('error', NO_CONNECTION);
      this.emitError('INTERNAL_ERROR', NO_CONNECTION);
      return;
    }
    this.reconnectAttempts += 1;
    // Up to a fifth sooner or later, so that eight phones do not all knock at the same moment.
    const wait = Math.min(this.maxReconnectDelayMs, this.baseReconnectDelayMs * Math.pow(1.8, Math.min(12, this.reconnectAttempts - 1)));
    const delay = Math.round(wait * (0.8 + Math.random() * 0.4));
    this.setStatus('reconnecting');
    this.clearReconnectTimer();
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.disposed || this.intentionalClose) return;
      if (!getIsAppActive()) { this.pendingReconnectOnResume = true; return; }
      this.openSocket(true);
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) { clearTimeout(this.connectTimer); this.connectTimer = null; }
  }

  private teardownSocket(code: number, reason: string): void {
    this.clearConnectTimer();
    this.stopHeartbeat();
    const socket = this.ws;
    this.ws = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
    try { socket.close(code, reason); } catch { /* ignore */ }
  }

  private setStatus(next: CoopConnectionStatus, detail?: string): void {
    if (this.status === next && detail === undefined) return;
    this.status = next;
    notifyAll(this.statusListeners, next, detail);
  }

  private emitError(code: string, message: string): void {
    notifyAll(this.errorListeners, { code, message });
  }
}
