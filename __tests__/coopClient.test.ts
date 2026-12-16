import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';
import { CoopClient, checkCoopServerHealth, createCoopRoom, type CoopWebSocketLike } from '@/coop/client';
import { buildCoopWsUrl, isTrustedCoopServerOrigin, resolveCoopServerConfig } from '@/coop/config';
import { COOP_CODE_ALPHABET, COOP_MAX_BOSS_HP, COOP_MAX_SINGLE_HIT_DAMAGE, createEmptySynergyCounters, generateRoomCode, isStrictRoomCode, normalizeRoomCode, parseClientMessage, parseServerMessage, type CoopRoomSnapshot, type CoopServerMessage } from '@/coop/protocol';

class MockWebSocket implements CoopWebSocketLike {
  static instances: MockWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(url: string) { this.url = url; MockWebSocket.instances.push(this); }
  send(data: string) { this.sent.push(data); }
  close(code?: number, reason?: string) { this.readyState = 3; this.closedWith = { code, reason }; }
  simulateOpen() { this.readyState = 1; this.onopen?.({}); }
  simulateMessage(payload: CoopServerMessage | string) { this.onmessage?.({ data: typeof payload === 'string' ? payload : JSON.stringify(payload) }); }
  simulateClose(code = 1006, reason = 'network_drop') { this.readyState = 3; this.onclose?.({ code, reason, wasClean: code === 1000 }); }
}

const makeSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'K7NP', phase: 'lobby', createdAt: 1000, updatedAt: 1000, seed: 4242, ascension: 0, themePacks: ['pyro_blasts', 'webs_echoes'],
  act: 1, floor: 1, currentNodeId: null,
  players: [{ playerId: 'host-1', role: 'host', name: 'Tabby', fighter: 'Orange Tabby', ready: false, connected: true, lastSeenAt: 1000, hearts: 5, maxHearts: 5, combo: 0, caged: false, rescueProgress: 0, rescueNeeded: 3, votedNodeId: null, phaseReady: false }],
  mapVotes: { 'host-1': null }, phaseReady: { 'host-1': false }, fight: null, seq: 1, ...overrides,
});

describe('Co-Op protocol validators & room codes', () => {
  it('generates 4-char unambiguous uppercase codes without I, O, 0, or 1', () => {
    for (let i = 0; i < 64; i++) {
      const code = generateRoomCode();
      expect([code.length, isStrictRoomCode(code)]).toEqual([4, true]);
      expect(code).not.toMatch(/[IO01]/);
      for (const ch of code) expect(COOP_CODE_ALPHABET).toContain(ch);
    }
  });

  it('normalizes valid 4-char codes and strictly rejects malformed or ambiguous (0/1/I/O) codes', () => {
    expect([
      normalizeRoomCode(' fx7p '),
      normalizeRoomCode('k7-np'),
      normalizeRoomCode('AB'),
      normalizeRoomCode('ABCDE'),
      normalizeRoomCode(null),
      normalizeRoomCode('FOX7'),
      normalizeRoomCode('ASH1'),
      normalizeRoomCode('0ABC'),
      normalizeRoomCode('I234'),
    ]).toEqual(['FX7P', 'K7NP', null, null, null, null, null, null, null]);
  });

  it('validates and clamps client messages safely', () => {
    expect(parseClientMessage({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE + 123_456, combo: 4, isRainbow: true })).toEqual({ type: 'DEAL_DAMAGE', amount: COOP_MAX_SINGLE_HIT_DAMAGE, combo: 4, isRainbow: true });
    expect(parseClientMessage({ type: 'START_FIGHT', nodeId: 'a3-boss', foeName: 'Starfall Sovereign', bossMaxHp: 3_600_000 })).toEqual({ type: 'START_FIGHT', nodeId: 'a3-boss', foeName: 'Starfall Sovereign', bossMaxHp: 3_600_000 });
    expect(parseClientMessage({ type: 'START_FIGHT', nodeId: 'a9-boss', foeName: 'Endless Sovereign', bossMaxHp: COOP_MAX_BOSS_HP * 2 })).toEqual({ type: 'START_FIGHT', nodeId: 'a9-boss', foeName: 'Endless Sovereign', bossMaxHp: COOP_MAX_BOSS_HP });
    expect([parseClientMessage({ type: 'DEAL_DAMAGE', amount: -5 }), parseClientMessage({ type: 'UNKNOWN_OP' }), parseClientMessage('not-json')]).toEqual([null, null, null]);
    expect(parseClientMessage({ type: 'SYNERGY_DELTA', deltas: { burn: 3, links: 2, invalid_key: 99, holo: -4 } })).toEqual({ type: 'SYNERGY_DELTA', deltas: { burn: 3, links: 2 } });
    expect(parseClientMessage({ type: 'SEND_GIFT', kind: 'shop_gift', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 } })).toEqual({ type: 'SEND_GIFT', kind: 'shop_gift', shopGift: { giftType: 'weapon', weaponId: 'blast-powder', weaponLevel: 2 } });
  });

  it('validates server messages', () => {
    expect(parseServerMessage(JSON.stringify({ type: 'SNAPSHOT', snapshot: makeSnapshot(), yourPlayerId: 'host-1', sessionToken: 'tok-1' }))?.type).toBe('SNAPSHOT');
    expect([parseServerMessage({ type: 'SNAPSHOT' }), parseServerMessage({ type: 'BOGUS' })]).toEqual([null, null]);
  });
});

describe('Co-Op server URL config resolution', () => {
  it('prioritizes explicit > query > env > local dev fallback and allowlists ?coopServer= origins (#9)', () => {
    expect(resolveCoopServerConfig({ explicitServerUrl: 'wss://coop.example.com/v1/', querySearch: '?coopServer=http://127.0.0.1:9999', envUrl: 'https://env.example.com' })).toEqual({ httpBaseUrl: 'https://coop.example.com/v1', wsBaseUrl: 'wss://coop.example.com/v1', source: 'explicit' });
    expect(resolveCoopServerConfig({ querySearch: '?mode=summit&coop=FOX7&coopServer=http://127.0.0.1:8787', envUrl: 'https://env.example.com' })).toEqual({ httpBaseUrl: 'http://127.0.0.1:8787', wsBaseUrl: 'ws://127.0.0.1:8787', source: 'query' });
    expect(resolveCoopServerConfig({ querySearch: '', envUrl: 'wss://trioevo-coop.workers.dev' })).toEqual({ httpBaseUrl: 'https://trioevo-coop.workers.dev', wsBaseUrl: 'wss://trioevo-coop.workers.dev', source: 'env' });
    expect(resolveCoopServerConfig({ querySearch: '', envUrl: '' })).toEqual({ httpBaseUrl: 'https://api.trioevo.com', wsBaseUrl: 'wss://api.trioevo.com', source: 'default' });

    // #9: Reject untrusted attacker query origins and disallow localhost when not in dev
    expect(isTrustedCoopServerOrigin('https://api.trioevo.com', false)).toBe(true);
    expect(isTrustedCoopServerOrigin('https://attacker.example', true)).toBe(false);
    expect(isTrustedCoopServerOrigin('http://127.0.0.1:8787', false)).toBe(false);
    expect(isTrustedCoopServerOrigin('http://127.0.0.1:8787', true)).toBe(true);
    expect(isTrustedCoopServerOrigin('https://user:pass@api.trioevo.com', true)).toBe(false);
    expect(resolveCoopServerConfig({ querySearch: '?coopServer=https://evil.attacker.tld', envUrl: '' })).toEqual({
      httpBaseUrl: 'https://api.trioevo.com', wsBaseUrl: 'wss://api.trioevo.com', source: 'default',
    });
  });

  it('builds encoded WebSocket room URLs', () => {
    const wsUrl = buildCoopWsUrl(resolveCoopServerConfig({ explicitServerUrl: 'http://127.0.0.1:8787' }), { code: 'k7np', playerId: 'p_host', name: 'Sly Fox', fighter: 'Sly Fox', sessionToken: 'tok-abc' });
    for (const part of ['ws://127.0.0.1:8787/room/K7NP/ws?', 'playerId=p_host', 'name=Sly+Fox', 'fighter=Sly+Fox', 'sessionToken=tok-abc']) expect(wsUrl).toContain(part);
  });
});

describe('CoopClient HTTP helpers, reconnect/snapshot flow, and lifecycle guardrails', () => {
  beforeEach(() => { jest.useFakeTimers(); MockWebSocket.instances = []; __setAppActiveForTests(true); resetPerfViolations(); });
  afterEach(() => { __setAppActiveForTests(true); jest.useRealTimers(); });

  it('creates rooms via POST /room and checks /health', async () => {
    const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/room')) return { ok: true, status: 201, json: async () => ({ code: 'K7NP', wsPath: '/room/K7NP/ws' }) } as Response;
      if (url.endsWith('/health')) return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    }) as unknown as typeof fetch;
    expect(await createCoopRoom({ serverUrl: 'http://127.0.0.1:8787', fetchImpl: fetchMock })).toEqual({ code: 'K7NP', wsPath: '/room/K7NP/ws', serverUrl: 'http://127.0.0.1:8787' });
    expect(await checkCoopServerHealth({ serverUrl: 'http://127.0.0.1:8787', fetchImpl: fetchMock })).toBe(true);
  });

  it('hydrates snapshots, patches live combat events, and reconnects with session token', () => {
    const client = new CoopClient({ serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby', heartbeatMs: 5000, baseReconnectDelayMs: 500, WebSocketImpl: MockWebSocket });
    const snapshots: CoopRoomSnapshot[] = [], statuses: string[] = [];
    client.onSnapshot(s => snapshots.push(s));
    client.onStatusChange(st => statuses.push(st));

    client.connect('K7NP');
    expect(MockWebSocket.instances).toHaveLength(1);
    const ws1 = MockWebSocket.instances[0];
    expect(ws1.url).toContain('ws://127.0.0.1:8787/room/K7NP/ws?');
    ws1.simulateOpen();
    expect(client.getStatus()).toBe('connected');
    expect(JSON.parse(ws1.sent[0])).toMatchObject({ type: 'JOIN', playerId: 'host-1' });

    const fightSnap = makeSnapshot({
      phase: 'fight', seq: 5,
      fight: { fightId: 'f1', nodeId: 'n0', foeName: 'Starlight Sentinel', bossHp: 350, bossMaxHp: 350, waveIndex: 0, totalWaves: 1, startedAt: 1000, timerSec: 120, parryPhase: 'calm', parryMsLeft: 8000, parryDurationMs: 8000, parryStallsUsed: 0, boardHasCounter: {}, fairnessStalled: false, synergy: createEmptySynergyCounters(), damageByPlayer: {}, setsByPlayer: {}, totalParries: 0, outcome: 'active' },
    });
    ws1.simulateMessage({ type: 'SNAPSHOT', snapshot: fightSnap, yourPlayerId: 'host-1', sessionToken: 'session-secret-1' });
    expect([client.getSessionToken(), client.getSnapshot()?.fight?.bossHp]).toEqual(['session-secret-1', 350]);

    expect(client.dealDamage({ amount: 42, combo: 2 })).toBe(true);
    ws1.simulateMessage({ type: 'BOSS_DAMAGED', fromPlayerId: 'host-1', amount: 42, bossHp: 308, bossMaxHp: 350, combo: 2, lethal: false, seq: 6 });
    expect([client.getSnapshot()?.fight?.bossHp, client.getLocalPlayer()?.combo]).toEqual([308, 2]);

    ws1.simulateClose(1006, 'drop');
    expect(client.getStatus()).toBe('reconnecting');
    jest.advanceTimersByTime(500);
    expect(MockWebSocket.instances).toHaveLength(2);
    const ws2 = MockWebSocket.instances[1];
    expect(ws2.url).toContain('sessionToken=session-secret-1');
    ws2.simulateOpen();
    expect(client.getStatus()).toBe('connected');
    expect(snapshots.length).toBeGreaterThanOrEqual(2);
    expect(statuses).toContain('reconnecting');
    client.dispose();
  });

  it('pauses heartbeat interval on background and resumes cleanly on foreground with zero perf violations', () => {
    const client = new CoopClient({ serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', heartbeatMs: 5000, baseReconnectDelayMs: 500, WebSocketImpl: MockWebSocket });
    client.connect('K7NP');
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();
    expect([getPerfSnapshot().activeIntervals, getPerfSnapshot().intervalsByLabel['CoopClient.heartbeat']]).toEqual([1, 1]);
    jest.advanceTimersByTime(5000);
    expect(ws1.sent).toContain('ping');

    __setAppActiveForTests(false);
    expect([getPerfSnapshot().activeIntervals, getPerfSnapshot().violations.length]).toEqual([0, 0]);
    ws1.simulateClose(1006, 'bg_drop');
    jest.advanceTimersByTime(30_000);
    expect(MockWebSocket.instances).toHaveLength(1);

    __setAppActiveForTests(true);
    expect(MockWebSocket.instances).toHaveLength(2);
    MockWebSocket.instances[1].simulateOpen();
    expect(getPerfSnapshot().activeIntervals).toBe(1);
    client.dispose();
    expect([getPerfSnapshot().activeIntervals, getPerfSnapshot().violations.length]).toEqual([0, 0]);
  });

  it('[#65] pong-timeout watchdog tears down half-open socket when pong never arrives and resets when pong is received', () => {
    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby',
      heartbeatMs: 4000, pongTimeoutMs: 1500, baseReconnectDelayMs: 500, WebSocketImpl: MockWebSocket,
    });
    const statuses: string[] = [];
    client.onStatusChange(st => statuses.push(st));

    client.connect('K7NP');
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();

    // First heartbeat: server replies 'pong' within pongTimeoutMs -> socket stays healthy
    jest.advanceTimersByTime(4000);
    expect(ws1.sent).toContain('ping');
    ws1.simulateMessage('pong');
    jest.advanceTimersByTime(2000);
    expect(ws1.closedWith).toBeNull();
    expect(MockWebSocket.instances).toHaveLength(1);

    // Second heartbeat: server goes silent -> watchdog fires at pongTimeoutMs and schedules reconnect
    jest.advanceTimersByTime(2000);
    expect(ws1.sent.filter(s => s === 'ping')).toHaveLength(2);
    jest.advanceTimersByTime(1500);
    expect(ws1.closedWith).toEqual({ code: 4008, reason: 'heartbeat_timeout' });
    expect(statuses).toContain('reconnecting');
    jest.advanceTimersByTime(600);
    expect(MockWebSocket.instances).toHaveLength(2);
    client.dispose();
  });

  it('[#10, #63, #99] handles 4006 UNAUTHORIZED_RECONNECT without reconnecting, sends LEAVE_FIGHT, and strips legacy skillNodes', () => {
    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby',
      WebSocketImpl: MockWebSocket,
    });
    const statuses: { st: string; detail?: string }[] = [];
    client.onStatusChange((st, detail) => statuses.push({ st, detail }));

    client.connect('K7NP');
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();
    expect(client.leaveFight()).toBe(true);
    expect(JSON.parse(ws1.sent[ws1.sent.length - 1])).toEqual({ type: 'LEAVE_FIGHT' });

    ws1.simulateClose(4006, 'UNAUTHORIZED_RECONNECT');
    expect(statuses[statuses.length - 1]).toMatchObject({ st: 'error' });
    expect(statuses[statuses.length - 1].detail).toMatch(/session token/i);
    jest.advanceTimersByTime(10_000);
    expect(MockWebSocket.instances).toHaveLength(1);

    // #99: dead skillNodes field is stripped from parsed build state
    const parsedSync = parseClientMessage({
      type: 'SYNC_PLAYER_STATE',
      build: {
        fighter: 'Orange Tabby',
        weapons: ['blast-powder'],
        weaponLevels: { 'blast-powder': 2 },
        skillNodes: ['legacy-node-1', 'legacy-node-2'],
      },
    });
    expect(parsedSync?.type).toBe('SYNC_PLAYER_STATE');
    if (parsedSync?.type === 'SYNC_PLAYER_STATE') {
      expect('skillNodes' in (parsedSync.build as unknown as Record<string, unknown>)).toBe(false);
    }
    client.dispose();
  });
});
