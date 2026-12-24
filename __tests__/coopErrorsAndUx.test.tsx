import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { toFriendlyError,isTechnicalErrorString } from '@/utils/friendlyError';
import { CoopClient } from '@/coop/client';
import { parseClientMessage } from '@/coop/protocol';
import {
SpotlightAppProvider
} from '@/spotlight';
import type { Anchors } from '@/fx/anchors';
import { MockCoopWebSocket } from './testUtils/coopSpireTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  band: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn(), audition: jest.fn() },
  music: { setMood: jest.fn(), playScreenMusic: jest.fn(), stop: jest.fn() },
}));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/utils/clipboard', () => ({ copyToClipboard: jest.fn(async () => true) }));

const SAFE_METRICS = { frame: { x: 0, y: 0, width: 375, height: 667 }, insets: { top: 20, right: 0, bottom: 16, left: 0 } };
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);
const wrapCoach = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <SpotlightAppProvider initialSpeaker="Orange Tabby">{node}</SpotlightAppProvider>
  </SafeAreaProvider>
);

const makeMockAnchors = (): Anchors => ({
  ref: () => () => undefined,
  rootRef: () => undefined,
  rect: () => ({ x: 16, y: 260, w: 96, h: 120 }),
  measure: jest.fn(),
  bump: jest.fn(),
  onBump: () => () => undefined,
});

describe('Deliverable 4: toFriendlyError global error sanitizer', () => {
  it('translates technical WebSocket, JSON, HTTP, network, checksum, and runtime errors into warm plain English', () => {
    const technicalInputs: unknown[] = [
      'Malformed or unsupported message payload.',
      'Unexpected token < in JSON at position 0',
      new TypeError('Failed to fetch'),
      new Error('NetworkError when attempting to fetch resource'),
      'WebSocket connection to wss://example.com failed',
      'Request failed (HTTP 502)',
      'HTTP 429 Too Many Requests',
      'HTTP 404 Not Found',
      'HTTP 401 Unauthorized',
      'HTTP 413 Payload Too Large',
      'Checksum mismatch in backup payload',
      new Error('SyntaxError: invalid base64 payload'),
      'AbortError: The operation was aborted',
      'Cannot read properties of undefined (reading "foo")',
    ];

    for (const input of technicalInputs) {
      const out = toFriendlyError(input);
      expect(out.length).toBeGreaterThan(10);
      expect(out).not.toMatch(/malformed|payload|TypeError|SyntaxError|WebSocket|HTTP \d{3}|checksum|base64|undefined/i);
    }

    expect(isTechnicalErrorString('Malformed or unsupported message payload.')).toBe(true);
    expect(isTechnicalErrorString('TypeError: Failed to fetch')).toBe(true);
    expect(isTechnicalErrorString('That room is already full.')).toBe(false);
  });

  it('passes through already-friendly messages and uses fallback for empty inputs', () => {
    expect(toFriendlyError('You were removed from the party by the host.')).toBe('You were removed from the party by the host.');
    expect(toFriendlyError('', 'Custom fallback.')).toBe('Custom fallback.');
    expect(toFriendlyError(null, 'Custom fallback.')).toBe('Custom fallback.');
    expect(toFriendlyError({ code: 'KICKED_BY_HOST', message: 'Kicked' })).toBe('You were removed from the party by the host.');
  });
});

describe('Deliverable 3: CoopClient & Hook KICK_PLAYER + KICKED_BY_HOST handling', () => {
  beforeEach(() => {
    MockCoopWebSocket.instances = [];
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends KICK_PLAYER wire message and handles KICKED_BY_HOST + close 4004 without reconnecting', () => {
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: 'p2' })).toEqual({ type: 'KICK_PLAYER', targetPlayerId: 'p2' });
    expect(parseClientMessage({ type: 'KICK_PLAYER', targetPlayerId: '   ' })).toBeNull();

    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787',
      playerId: 'p1',
      name: 'Host',
      WebSocketImpl: MockCoopWebSocket,
    });
    const errors: { code: string; message: string }[] = [];
    const statuses: string[] = [];
    client.onError(e => errors.push(e));
    client.onStatusChange(s => statuses.push(s));

    client.connect('K7NP');
    const ws = MockCoopWebSocket.instances[0];
    ws.simulateOpen();
    expect(client.kickPlayer('p2')).toBe(true);
    expect(ws.sent.map(s => JSON.parse(s))).toContainEqual({ type: 'KICK_PLAYER', targetPlayerId: 'p2' });

    // Simulate receiving KICKED_BY_HOST + close(4004, 'KICKED_BY_HOST')
    ws.onmessage?.({ data: JSON.stringify({ type: 'ERROR', code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }) });
    ws.onclose?.({ code: 4004, reason: 'KICKED_BY_HOST', wasClean: true });

    expect(errors).toEqual([{ code: 'KICKED_BY_HOST', message: 'You were removed from the party by the host.' }]);
    expect(statuses).not.toContain('reconnecting');

    // Advancing timers must NOT spawn any reconnect socket!
    jest.advanceTimersByTime(15_000);
    expect(MockCoopWebSocket.instances).toHaveLength(1);
    client.dispose();
  });
});
