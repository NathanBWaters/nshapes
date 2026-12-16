import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { CoopClient, createCoopRoom, type CoopWebSocketLike } from '@/coop/client';
import {
  COOP_MAX_SINGLE_HIT_DAMAGE, createEmptySynergyCounters, type CoopRoomSnapshot, type CoopServerMessage,
} from '@/coop/protocol';
import { buildAdventureCoopShareUrl, parseShareUrlParams } from '@/adventure/dailySeed';

class MockWebSocket implements CoopWebSocketLike {
  static instances: MockWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
  send(data: string): void { this.sent.push(data); }
  close(): void { this.readyState = 3; }
  simulateOpen(): void { this.readyState = 1; this.onopen?.({}); }
  simulateMessage(payload: CoopServerMessage): void { this.onmessage?.({ data: JSON.stringify(payload) }); }
}

const mkPlayer = (playerId: string, role: 'host' | 'guest', name: string, fighter: 'Orange Tabby' | 'Sly Fox', spectatingFight: boolean) => ({
  playerId, role, name, fighter, ready: false, connected: true, lastSeenAt: 1000, hearts: 5, maxHearts: 5,
  combo: 0, caged: false, rescueProgress: 0, rescueNeeded: 3, votedNodeId: null, phaseReady: false, spectatingFight,
});

const makeAdventureSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'ADV7', mode: 'adventure', adventureLevelId: null, phase: 'map', createdAt: 1000, updatedAt: 1000,
  seed: 1234, ascension: 0, themePacks: [], act: 1, floor: 1, currentNodeId: null,
  players: [mkPlayer('host-1', 'host', 'Tabby', 'Orange Tabby', false), mkPlayer('guest-2', 'guest', 'Fox', 'Sly Fox', true)],
  mapVotes: {}, phaseReady: {}, fight: null, seq: 1, ...overrides,
});

describe('Adventure Co-Op Client & Share URLs', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    __setAppActiveForTests(true);
  });

  it('builds and round-trip parses Adventure Co-Op share URLs with optional levelId and coopServer', () => {
    const basic = buildAdventureCoopShareUrl({ code: 'fx7p' });
    expect(basic).toBe('https://trioevo.com/?mode=adventure&coop=FX7P');
    expect(parseShareUrlParams(basic)).toEqual({ mode: 'adventure', coop: 'FX7P' });

    const withLevelAndServer = buildAdventureCoopShareUrl({
      code: 'k7np', levelId: '2-10', baseUrl: 'https://play.trioevo.com/', coopServer: 'http://127.0.0.1:8787',
    });
    expect(withLevelAndServer).toBe('https://play.trioevo.com/?mode=adventure&coop=K7NP&level=2-10&coopServer=http%3A%2F%2F127.0.0.1%3A8787');
    expect(parseShareUrlParams(withLevelAndServer)).toEqual({
      mode: 'adventure', coop: 'K7NP', levelId: '2-10', coopServer: 'http://127.0.0.1:8787',
    });
  });

  it('creates adventure rooms with { mode: "adventure" } via createCoopRoom and CoopClient.createRoom', async () => {
    const fetchMock = jest.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : {};
      return { ok: true, status: 201, json: async () => ({ code: 'ADV7', wsPath: '/room/ADV7/ws', mode: parsedBody.mode ?? 'summit' }) } as Response;
    });
    const fetchImpl = fetchMock as unknown as typeof fetch;

    expect(await createCoopRoom({ serverUrl: 'http://127.0.0.1:8787', mode: 'adventure', fetchImpl })).toEqual({
      code: 'ADV7', wsPath: '/room/ADV7/ws', mode: 'adventure', serverUrl: 'http://127.0.0.1:8787',
    });

    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby', fetchImpl, WebSocketImpl: MockWebSocket,
    });
    expect((await client.createRoom({ mode: 'adventure' })).mode).toBe('adventure');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ mode: 'adventure' });
    client.dispose();
  });

  it('sends Adventure client messages and patches WAVE_ADVANCED, PLAYER_MOVES_EXHAUSTED_SYNC, and ADVENTURE_LEVEL_SELECTED snapshots', () => {
    expect(COOP_MAX_SINGLE_HIT_DAMAGE).toBe(1_000_000_000_000);
    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby', mode: 'adventure', WebSocketImpl: MockWebSocket,
    });
    client.connect('ADV7');
    const ws = MockWebSocket.instances[0];
    const lastSent = () => JSON.parse(ws.sent[ws.sent.length - 1]);
    ws.simulateOpen();
    expect(JSON.parse(ws.sent[0])).toMatchObject({ type: 'JOIN', playerId: 'host-1', mode: 'adventure' });
    ws.simulateMessage({ type: 'SNAPSHOT', snapshot: makeAdventureSnapshot(), yourPlayerId: 'host-1', sessionToken: 'tok-adv' });

    expect(client.selectAdventureLevel('2-10', { openPreview: true })).toBe(true);
    expect(lastSent()).toEqual({ type: 'SELECT_ADVENTURE_LEVEL', levelId: '2-10', openPreview: true });
    ws.simulateMessage({ type: 'ADVENTURE_LEVEL_SELECTED', levelId: '2-10', phase: 'preview', seq: 2 });
    expect(client.getSnapshot()).toMatchObject({ adventureLevelId: '2-10', phase: 'preview' });
    expect(client.getSnapshot()?.players.every(p => !p.spectatingFight)).toBe(true);

    const waveOpts = {
      fightId: 'hydra-1', nodeId: '2-10', levelId: '2-10', foeName: 'Head I', bossMaxHp: 600, totalWaves: 3,
      waveMaxHps: [600, 900, 1200], waveFoeNames: ['Head I', 'Head II', 'Alpha Head'], moveLimit: 12, timerSec: 0,
    };
    expect(client.startFight(waveOpts)).toBe(true);
    expect(lastSent()).toMatchObject({ type: 'START_FIGHT', waveMaxHps: [600, 900, 1200], waveFoeNames: ['Head I', 'Head II', 'Alpha Head'], moveLimit: 12, levelId: '2-10', timerSec: 0 });
    ws.simulateMessage({
      type: 'FIGHT_STARTED', seq: 3,
      fight: {
        ...waveOpts, bossHp: 600, waveIndex: 0, movesExhaustedByPlayer: {}, activeFighterIds: ['host-1', 'guest-2'],
        startedAt: 1000, parryPhase: 'windup', parryMsLeft: 4000, parryDurationMs: 5000, parryStallsUsed: 0,
        parryByPlayer: { 'host-1': 'windup' }, boardHasCounter: { 'host-1': true }, fairnessStalled: false,
        synergy: createEmptySynergyCounters(), damageByPlayer: {}, setsByPlayer: {}, totalParries: 0, outcome: 'active',
      },
    });

    ws.simulateMessage({ type: 'WAVE_ADVANCED', waveIndex: 1, totalWaves: 3, foeName: 'Head II', bossHp: 900, bossMaxHp: 900, seq: 4 });
    expect(client.getSnapshot()?.fight).toMatchObject({ waveIndex: 1, foeName: 'Head II', bossHp: 900, bossMaxHp: 900, parryPhase: 'calm' });

    expect(client.reportMovesExhausted(12)).toBe(true);
    expect(lastSent()).toEqual({ type: 'PLAYER_MOVES_EXHAUSTED', movesUsed: 12 });
    ws.simulateMessage({ type: 'PLAYER_MOVES_EXHAUSTED_SYNC', playerId: 'host-1', movesExhaustedByPlayer: { 'host-1': true }, seq: 5 });
    expect(client.getSnapshot()?.fight?.movesExhaustedByPlayer).toEqual({ 'host-1': true });

    expect(client.returnToAdventureMap()).toBe(true);
    expect(lastSent()).toEqual({ type: 'RETURN_TO_ADVENTURE_MAP' });
    ws.simulateMessage({ type: 'PHASE_ADVANCED', fromPhase: 'reward', toPhase: 'map', act: 1, floor: 1, seq: 6 });
    expect(client.getSnapshot()).toMatchObject({ phase: 'map', fight: null });
    client.dispose();
  });
});
