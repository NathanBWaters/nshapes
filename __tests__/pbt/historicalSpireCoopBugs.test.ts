/**
 * Historical Starfall Summit (Spire), Co-Op, Social, Analytics & Feedback Bug Property Tests
 * ==========================================================================================
 * Turns uncovered historical Spire, Co-Op, Social, PostHog Analytics & Feedback bug fixes
 * mined from `git log origin/main` into generalized `fast-check` properties.
 *
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import * as fc from 'fast-check';
import {
__enableAnalyticsForTests,
__resetAnalyticsForTests,
capture,
flush,
touchSession,
} from '@/analytics/posthog';

import { CoopClient,type CoopWebSocketLike } from '@/coop/client';

import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot,resetPerfViolations } from '@/utils/perfWatchdog';
import { pbtParams } from './harness';

const mockStorageMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((k: string) => mockStorageMap.get(k)),
    set: jest.fn((k: string, v: string) => {
      mockStorageMap.set(k, v);
    }),
    remove: jest.fn((k: string) => {
      mockStorageMap.delete(k);
    }),
  },
}));

class MockWebSocket implements CoopWebSocketLike {
  static instances: MockWebSocket[] = [];
  readyState = 0;
  url: string;
  closed = false;
  onopen: (() => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
  send(): void {}
  close(): void {
    this.closed = true;
    this.readyState = 3;
  }
  simulateOpen(): void {
    this.readyState = 1;
    this.onopen?.();
  }
}

describe('Historical Starfall Summit (Spire), Co-Op, Social & Analytics Bug Properties', () => {
  beforeEach(() => {
    mockStorageMap.clear();
  });

  // ── 485b042f BUG-NET-10: CoopClient socket hygiene & token isolation ──────
  it('[485b042f BUG-NET-10] CoopClient.connect(invalidCode) tears down prior socket & heartbeat, and switching playerId clears sessionToken', () => {
    jest.useFakeTimers();
    __setAppActiveForTests(true);
    try {
      fc.assert(
        fc.property(
          fc.constantFrom('BAD', '', '12', 'TOOLONG', '!!!', 'A B'),
          fc.stringMatching(/^[a-z0-9]{4,10}$/),
          fc.stringMatching(/^[a-z0-9]{4,10}$/),
          (badCode, pid1, pid2) => {
            if (pid1 === pid2) return;
            MockWebSocket.instances = [];
            resetPerfViolations();
            const client = new CoopClient({
              serverUrl: 'http://127.0.0.1:8787',
              playerId: pid1,
              name: 'Tabby',
              fighter: 'Orange Tabby',
              heartbeatMs: 5000,
              WebSocketImpl: MockWebSocket,
            });
            client.connect('K7NP', { sessionToken: `tok-${pid1}` });
            const ws1 = MockWebSocket.instances[0];
            ws1.simulateOpen();
            expect(getPerfSnapshot().activeIntervals).toBeGreaterThanOrEqual(1);

            client.connect(badCode);
            expect(ws1.closed).toBe(true);
            expect(client.getStatus()).toBe('error');
            expect(getPerfSnapshot().activeIntervals).toBe(0);

            client.connect('K7NP', { playerId: pid1, sessionToken: `tok-${pid1}` });
            expect(client.getSessionToken()).toBe(`tok-${pid1}`);
            client.connect('K7NP', { playerId: pid2 });
            expect(client.getSessionToken()).toBeNull();
            const latestWs = MockWebSocket.instances[MockWebSocket.instances.length - 1];
            expect(latestWs.url).not.toContain(`tok-${pid1}`);

            client.dispose();
            expect(getPerfSnapshot().activeIntervals).toBe(0);
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    } finally {
      jest.useRealTimers();
      __setAppActiveForTests(true);
    }
  });

  // ── 485b042f BUG-NET-21: PostHog session corruption & retry hygiene ───────
  it('[485b042f BUG-NET-21] PostHog guards arbitrary corrupted/partial session JSON, omits initial_mode on app_opened, and keeps retryable HTTP (408/429/5xx) queued while dropping 4xx', async () => {
    const origFetch = global.fetch;
    try {
      const arbCorruptSession = fc.oneof(
        fc.constant('{broken json'),
        fc.constant('null'),
        fc.constant('[]'),
        fc.constant('42'),
        fc.record({
          sessionId: fc.option(fc.string({ maxLength: 16 }), { nil: undefined }),
          lastActivityAtMs: fc.option(fc.oneof(fc.integer({ min: -1000, max: Date.now() + 1000 }), fc.constant('bad')), {
            nil: undefined,
          }),
          sessionNumber: fc.option(fc.oneof(fc.constant('NaN'), fc.constant(-5), fc.constant(null)), { nil: undefined }),
          fightIndex: fc.option(fc.oneof(fc.constant('oops'), fc.constant(-1), fc.constant(null)), { nil: undefined }),
        }).map(o => JSON.stringify(o))
      );

      await fc.assert(
        fc.asyncProperty(
          arbCorruptSession,
          fc.constantFrom(408, 429, 500, 502, 503, 504, 400, 401, 403, 404),
          fc.stringMatching(/^[a-z_]{3,16}$/),
          async (corruptJson, status, eventName) => {
            mockStorageMap.clear();
            __resetAnalyticsForTests();
            __enableAnalyticsForTests();

            // Corrupted/partial session JSON never yields NaN or negative counters
            mockStorageMap.set('analytics_session_v1', corruptJson);
            const sess = touchSession(Date.now(), { incrementFight: true });
            expect(Number.isFinite(sess.sessionNumber) && sess.sessionNumber >= 1).toBe(true);
            expect(Number.isFinite(sess.fightIndex) && sess.fightIndex >= 1).toBe(true);

            const fetchMock = jest.fn();
            (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;

            fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
            capture('app_opened');
            await flush();
            const body = JSON.parse(fetchMock.mock.calls[0][1].body);
            expect(body.batch[0].properties.$set_once.initial_mode).toBeUndefined();

            const retryable = status >= 500 || status === 429 || status === 408;
            fetchMock.mockResolvedValueOnce({ ok: false, status });
            capture(`ev_${eventName}`);
            await flush();
            const queued = JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]');
            expect(queued).toHaveLength(retryable ? 1 : 0);
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });
});
