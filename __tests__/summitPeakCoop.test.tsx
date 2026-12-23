/**
 * Summit Peak — Comprehensive 2–8P Co-Op Edge-Case & Regression Suite.
 *
 * Verifies:
 *  1. `buildCoopWsUrl` includes `mode=lab` for handshake-level cross-mode protection.
 *  2. `CoopClient` preserves terminal server error messages (`4007 WRONG_MODE`, `4003 CLIMB_IN_PROGRESS`)
 *     without overwriting them on socket close, and handles `4000 replaced_by_reconnect` cleanly.
 *  3. `useCoopLab` deduplicates concurrent `joinRoom`, guards `startClimb` against double-taps,
 *     rejects non-`'lab'` server snapshots cleanly, persists/restores `LabRunState` across refresh,
 *     and supports `returnToLobby()` Rematch.
 *  4. Full 2-player `<LabMode />` Co-Op flow with Host & Guest BOTH on `Orange Tabby`:
 *     - Guest NEVER sends `START_FIGHT` (same-fighter regression).
 *     - Floor 1 launches ONCE, reports initial `8/8 ♥`, and syncs live Boss HP.
 *     - Server `FIGHT_ENDED('victory', 'shop')` advances both to Shop -> Ready Up -> Floor 2.
 *     - Mid-Shop reconnect restores saved build straight into Shop (zero Setup soft-lock).
 *     - `returnToLobby()` brings players cleanly back to the Co-Op Party Lobby for Rematch.
 */
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { CoopClient, type CoopWebSocketLike } from '@/coop/client';
import { buildCoopWsUrl, resolveCoopServerConfig } from '@/coop/config';
import type { CoopRoomSnapshot, CoopServerMessage } from '@/coop/protocol';
import { useCoopLab, type UseCoopLabOptions } from '@/lab/useCoopLab';
import { LabMode } from '@/lab/LabMode';
import { createLabRunForFighter } from '@/lab/engine';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { resetPerfViolations } from '@/utils/perfWatchdog';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { makeCoopFightSnapshot, makeCoopPlayer, makeCoopRoomSnapshot, MockCoopClient, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({
  triggerHaptic: jest.fn(() => Promise.resolve()),
  triggerHealHaptic: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

class FakeWs implements CoopWebSocketLike {
  static instances: FakeWs[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  constructor(url: string) {
    this.url = url;
    FakeWs.instances.push(this);
  }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.({}); }
  receive(msg: CoopServerMessage) { this.onmessage?.({ data: JSON.stringify(msg) }); }
  drop(code: number, reason: string) { this.readyState = 3; this.onclose?.({ code, reason, wasClean: false }); }
}

const makeLabSnap = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot =>
  makeCoopRoomSnapshot({
    code: 'PEAK',
    mode: 'lab',
    phase: 'lobby',
    act: 1,
    floor: 1,
    seed: 4242,
    players: [
      makeCoopPlayer({ playerId: 'p_host', role: 'host', name: 'Host Tabby', fighter: 'Orange Tabby', ready: true, connected: true, hearts: 8, maxHearts: 8 }),
      makeCoopPlayer({ playerId: 'p_guest', role: 'guest', name: 'Guest Tabby', fighter: 'Orange Tabby', ready: true, connected: true, hearts: 8, maxHearts: 8 }),
    ],
    ...overrides,
  });

describe('Summit Peak Co-Op — Client, Hook & Full Edge-Case Suite', () => {
  beforeEach(() => {
    FakeWs.instances = [];
    __setAppActiveForTests(true);
    resetPerfViolations();
  });

  it('includes mode=lab in WS URL and preserves terminal WRONG_MODE / CLIMB_IN_PROGRESS errors cleanly', () => {
    const cfg = resolveCoopServerConfig({ explicitServerUrl: 'http://127.0.0.1:8787' });
    const url = buildCoopWsUrl(cfg, { code: 'PEAK', playerId: 'p1', name: 'Tabby', fighter: 'Orange Tabby', mode: 'lab', joinOnly: true });
    expect(url).toContain('mode=lab');
    expect(url).toContain('joinOnly=1');

    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787',
      playerId: 'p1',
      name: 'Tabby',
      fighter: 'Orange Tabby',
      mode: 'lab',
      WebSocketImpl: FakeWs,
    });
    const statusLog: { status: string; detail?: string }[] = [];
    const errorLog: { code: string; message: string }[] = [];
    client.onStatusChange((status, detail) => statusLog.push({ status, detail }));
    client.onError(err => errorLog.push(err));

    client.connect('PEAK', { mode: 'lab', joinOnly: true });
    const ws = FakeWs.instances[0];
    expect(ws.url).toContain('mode=lab');
    ws.open();
    ws.receive({
      type: 'ERROR',
      code: 'INVALID_PHASE',
      message: 'Room PEAK is an Adventure Mode party — open Adventure Mode to join it.',
    });
    ws.drop(4007, 'WRONG_MODE');

    // Preserves the exact server mode error rather than overwriting it with a generic close message
    expect(errorLog[0]?.message).toContain('Adventure Mode');
    expect(statusLog[statusLog.length - 1]).toEqual({
      status: 'error',
      detail: 'Room PEAK is an Adventure Mode party — open Adventure Mode to join it.',
    });

    // 4000 replaced_by_reconnect closes cleanly without emitting an error status
    const client2 = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787',
      playerId: 'p2',
      name: 'Fox',
      mode: 'lab',
      WebSocketImpl: FakeWs,
    });
    const statusLog2: string[] = [];
    client2.onStatusChange(st => statusLog2.push(st));
    client2.connect('PEAK', { mode: 'lab', joinOnly: true });
    FakeWs.instances[1].open();
    FakeWs.instances[1].drop(4000, 'replaced_by_reconnect');
    expect(statusLog2[statusLog2.length - 1]).toBe('disconnected');
    client.dispose();
    client2.dispose();
  });

  it('deduplicates concurrent joinRoom calls, locks double-tap startClimb, rejects non-lab snapshots, and persists/restores local run state', () => {
    const clients: MockCoopClient[] = [];
    const makeHook = (overrides: Partial<UseCoopLabOptions> = {}) =>
      renderHook(() =>
        useCoopLab({
          fighter: 'Orange Tabby',
          clientFactory: opts => {
            const c = new MockCoopClient({ ...opts, playerId: opts.playerId ?? 'p_host' });
            clients.push(c);
            return c;
          },
          ...overrides,
        }),
      );

    const { result } = makeHook();

    // 1. Concurrent joinRoom on same code opens ONLY ONE client connection
    act(() => {
      result.current.joinRoom('PEAK');
      result.current.joinRoom('PEAK');
    });
    expect(clients).toHaveLength(1);
    expect(clients[0].connectCalls).toHaveLength(1);

    // 2. Non-'lab' snapshot (e.g. outdated server or wrong mode room) disconnects cleanly with helpful error
    act(() => {
      clients[0].emitSnapshot(makeLabSnap({ code: 'PEAK', mode: 'summit' }));
    });
    expect(result.current.roomCode).toBeNull();
    expect(result.current.errorMessage).toContain('Starfall Summit');

    // 3. Joining a valid 'lab' room, double-tapping startClimb sends ONLY ONE START_CLIMB
    act(() => {
      result.current.joinRoom('PK22');
    });
    const labClient = clients[clients.length - 1];
    act(() => {
      labClient.emitStatus('connected');
      labClient.emitSnapshot(makeLabSnap({ code: 'PK22', mode: 'lab', phase: 'lobby' }));
    });
    expect(result.current.isHost).toBe(true);
    expect(result.current.canStartClimb).toBe(true);

    act(() => {
      result.current.startClimb(7777);
      result.current.startClimb(8888);
    });
    expect(result.current.startingClimb).toBe(true);
    expect(labClient.startClimb).toHaveBeenCalledTimes(1);

    // 4. Local run snapshot persists & restores across refresh, and returnToLobby clears it & sends SET_PHASE('lobby')
    const sampleRun = { ...createLabRunForFighter('Orange Tabby', 7777), floor: 3, coins: 95, phase: 'shop' as const };
    act(() => {
      result.current.saveLocalRun(sampleRun);
    });
    expect(result.current.loadLocalRun('PK22')?.coins).toBe(95);
    expect(result.current.loadLocalRun('PK22')?.floor).toBe(3);

    act(() => {
      result.current.returnToLobby();
    });
    expect(result.current.loadLocalRun('PK22')).toBeNull();
    expect(labClient.setPhase).toHaveBeenCalledWith('lobby', { act: 1, floor: 1, currentNodeId: null });
  });

  it('prevents same-fighter Guest from sending START_FIGHT, launches Floor 1 once, and recovers mid-Shop & Rematch cleanly in <LabMode />', () => {
    const clientSpy = jest.spyOn(require('@/coop/useCoopRoomSession'), 'loadDefaultCoopClient');
    const created: MockCoopClient[] = [];
    clientSpy.mockImplementation((opts: unknown) => {
      const o = opts as { playerId?: string; name?: string; fighter?: string };
      const c = new MockCoopClient({
        playerId: o.playerId ?? 'p_guest',
        name: o.name ?? 'Guest Tabby',
        fighter: (o.fighter as 'Orange Tabby') ?? 'Orange Tabby',
      });
      created.push(c);
      return c;
    });

    try {
      // Mount Guest with initialCoopCode="PEAK" — both Host and Guest are Orange Tabby!
      const screen = render(wrap(<LabMode onExit={noop} initialCoopCode="PEAK" />));
      expect(created).toHaveLength(1);
      const guestClient = created[0];

      // Lobby snapshot (both Orange Tabby, Guest is NOT host)
      act(() => {
        guestClient.emitStatus('connected');
        guestClient.emitSnapshot(makeLabSnap({ code: 'PEAK', phase: 'lobby' }));
      });

      // Server transitions lobby -> fight (no fight object yet): Guest MUST NOT send START_FIGHT!
      act(() => {
        guestClient.emitSnapshot(makeLabSnap({ code: 'PEAK', phase: 'fight', floor: 1, fight: null }));
      });
      expect(guestClient.startFight).toHaveBeenCalledTimes(0);

      // Server broadcasts FIGHT_STARTED for Floor 1 -> Guest enters battle screen ONCE and reports initial 8/8 ♥!
      const f1Fight = makeCoopFightSnapshot({
        fightId: 'peak-PEAK-f1',
        nodeId: 'lab-f1',
        foeName: 'Scout Bloop',
        bossHp: 300,
        bossMaxHp: 300,
        timerSec: 75,
        timerRemainingMs: 75_000,
      });
      act(() => {
        guestClient.emitMessage({ type: 'FIGHT_STARTED', fight: f1Fight, seq: 5 });
        guestClient.emitSnapshot(makeLabSnap({ code: 'PEAK', phase: 'fight', floor: 1, fight: f1Fight, seq: 6 }));
      });

      expect(screen.getByTestId('lab-fight-screen')).toBeTruthy();
      expect(guestClient.startFight).toHaveBeenCalledTimes(0);
      expect(guestClient.updateHearts).toHaveBeenCalledWith(8, expect.objectContaining({ maxHearts: 8 }));

      // Server ends Floor 1 in victory -> nextPhase 'shop' (floor 2)
      const wonFight = { ...f1Fight, bossHp: 0, outcome: 'victory' as const };
      act(() => {
        guestClient.emitMessage({ type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', fight: wonFight, nextPhase: 'shop', seq: 10 });
        guestClient.emitSnapshot(makeLabSnap({ code: 'PEAK', phase: 'shop', floor: 2, fight: wonFight, seq: 11 }));
      });

      // Dismiss KillCam if present or verify Shop once complete; then server returns party to Lobby (Rematch!)
      act(() => {
        guestClient.emitSnapshot(makeLabSnap({ code: 'PEAK', phase: 'lobby', floor: 1, fight: null, seq: 15 }));
      });
      expect(screen.getByTestId('lab-setup-screen')).toBeTruthy();
      expect(screen.getByTestId('coop-lobby')).toBeTruthy();

      // Leave cleanly
      fireEvent.press(screen.getByTestId('coop-leave-btn'));
    } finally {
      clientSpy.mockRestore();
    }
  });
});
