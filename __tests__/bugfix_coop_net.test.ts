import React from 'react';
import { fireEvent,render,waitFor } from '@testing-library/react-native';
import { View,Text,TouchableOpacity } from 'react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot,resetPerfViolations } from '@/utils/perfWatchdog';
import { CoopClient } from '@/coop/client';
import { ensureSocialProfile } from '@/social/client';
import AnalyticsDashboard from '@/analytics/components/AnalyticsDashboard';
import {
__enableAnalyticsForTests,__resetAnalyticsForTests,capture,commitStagedEvent,flush,stageEvent,touchSession,
} from '@/analytics/posthog';

import { CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import {
__resetFeedbackStoreForTests,clearItemFeedback,flushPendingFeedback,getFeedbackSnapshot,saveItemFeedback
} from '@/feedback/store';
import { FeedbackComposer } from '@/feedback/components/FeedbackComposer';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { makeJsonResponse,makeLeaderboardEntry,MockCoopWebSocket,withPatchedProps } from './testUtils/coopSpireTestHarness';

const mockStorageMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((k: string) => mockStorageMap.get(k)),
    set: jest.fn((k: string, v: string) => { mockStorageMap.set(k, v); }),
    remove: jest.fn((k: string) => { mockStorageMap.delete(k); }),
  },
}));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('react-native-safe-area-context', () => require('./testUtils/mockPresets').mockSafeAreaContext(undefined, true));
jest.mock('@/audio', () => ({ sfx: jest.fn(), band: { play: jest.fn() } }));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconSimpleText());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterText());

let mockLastWeaponExplainerProps: Record<string, unknown> | null = null;

const el = React.createElement;
const profileResp = (overrides: Record<string, unknown> = {}) => makeJsonResponse({
  created: true,
  profile: { playerId: 'p-me', displayName: 'Me', fighter: 'Orange Tabby', friendCode: 'ME1234', createdAt: 1, updatedAt: 1, token: 'tok-me', ...overrides },
}, 201);
const leaderboardResp = (scope: string, entries: ReturnType<typeof makeLeaderboardEntry>[]) =>
  makeJsonResponse({ scope, metric: 'dpm', view: 'global', entries, selfEntry: null, friendCount: 0 });
const makeFeedbackEntry = (overrides: Record<string, unknown> = {}) => ({
  id: 'srv-1', targetType: 'weapon', targetId: 'blast-powder', targetName: 'Blast Powder',
  playerId: 'p-fb', playerCode: 'FB1234', authorName: 'FB', verdict: 'love', tags: [], note: 'Boom',
  copySnapshot: '', appVersion: '0.1.287', balanceEra: 'E42', status: 'open',
  createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000, ...overrides,
});
const withMockFetch = (impl: unknown, fn: () => Promise<void>) => withPatchedProps(globalThis, { fetch: impl }, fn);

describe('BUGFIX coop-net: Co-op client lifecycle & socket hygiene', () => {
  beforeEach(() => { jest.useFakeTimers(); MockCoopWebSocket.instances = []; __setAppActiveForTests(true); resetPerfViolations(); });
  afterEach(() => { jest.useRealTimers(); __setAppActiveForTests(true); });

  it('BUG-NET-10: connect(invalidCode) tears down previous socket & heartbeat, and switching playerId clears sessionToken', () => {
    const client = new CoopClient({ serverUrl: 'http://127.0.0.1:8787', playerId: 'host-1', name: 'Tabby', fighter: 'Orange Tabby', heartbeatMs: 5000, WebSocketImpl: MockCoopWebSocket });
    client.connect('K7NP', { sessionToken: 'tok-host-1' });
    const ws1 = MockCoopWebSocket.instances[0];
    ws1.simulateOpen();
    expect(getPerfSnapshot().activeIntervals).toBeGreaterThanOrEqual(1);

    client.connect('BAD');
    expect([ws1.closed, client.getStatus(), getPerfSnapshot().activeIntervals]).toEqual([true, 'error', 0]);

    client.connect('K7NP', { playerId: 'host-1', sessionToken: 'tok-host-1' });
    expect(client.getSessionToken()).toBe('tok-host-1');
    client.connect('K7NP', { playerId: 'guest-2' });
    expect(client.getSessionToken()).toBeNull();
    expect(MockCoopWebSocket.instances[2].url).not.toContain('sessionToken=tok-host-1');
    client.dispose();
  });
});

describe('BUGFIX coop-net: Social client, copyBuild, moderation, protocol & videoCapture', () => {
  beforeEach(() => { mockStorageMap.clear(); mockLastWeaponExplainerProps = null; });

  it('BUG-NET-17: concurrent ensureSocialProfile calls share a single POST /social/profile request', async () => {
    let resolvePost!: (res: Response) => void;
    const fetchImpl = jest.fn(() => new Promise<Response>(r => { resolvePost = r; })) as unknown as typeof fetch;
    const [p1, p2] = [
      ensureSocialProfile('Orange Tabby', 'Alice', { fetchImpl, serverBaseUrl: 'https://worker.test' }),
      ensureSocialProfile('Sly Fox', 'Alice2', { fetchImpl, serverBaseUrl: 'https://worker.test' }),
    ];
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    resolvePost(profileResp({ playerId: 'p-shared', displayName: 'Alice', friendCode: 'ALC999', token: 'tok-shared' }));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect([r1?.playerId, r2?.playerId]).toEqual(['p-shared', 'p-shared']);
  });
});

describe('BUGFIX coop-net: Analytics engine, dashboard & PostHog client', () => {
  beforeEach(() => { mockStorageMap.clear(); __resetAnalyticsForTests(); __enableAnalyticsForTests(); });

  it('BUG-NET-19: AnalyticsDashboard renders feedback tag percentage on 0..100% scale and includes tailwind drops in audit summary', () => {
    const view = render(el(AnalyticsDashboard, { initialSource: 'import' }));
    const baseProps = { app_version: CURRENT_BALANCE_ERA.minVersion, env: 'prod', mode: 'adventure', level_id: '2-1', outcome: 'won', sets: 6, duration_ms: 30_000 };
    fireEvent.changeText(view.getByTestId('analytics-import-input'), JSON.stringify([
      { event: 'fight_ended', distinct_id: 'u1', properties: { ...baseProps, fight_id: 'f-tag-1', fun_rating: 'up', fun_tags: ['close_call'] } },
      { event: 'fight_ended', distinct_id: 'u2', properties: { ...baseProps, fight_id: 'f-tw-1', tailwindActive: true } },
    ]));
    fireEvent.press(view.getByTestId('analytics-import-apply'));
    fireEvent.press(view.getByTestId('analytics-hygiene-toggle'));
    expect(view.getByText(/1 tailwind/i)).toBeTruthy();
    fireEvent.press(view.getByTestId('analytics-tab-enjoyment'));
    expect(view.getByText('1 (100.0%)')).toBeTruthy();
  });

  it('BUG-NET-21: posthog omits initial_mode until known, retries HTTP 429/408, drains mid-flush events, and guards corrupted session JSON', async () => {
    const fetchMock = jest.fn();
    await withMockFetch(fetchMock, async () => {
      mockStorageMap.set('analytics_session_v1', JSON.stringify({ sessionId: 's1', lastActivityAtMs: Date.now() }));
      const sess = touchSession(Date.now(), { incrementFight: true });
      expect(Number.isFinite(sess.sessionNumber) && Number.isFinite(sess.fightIndex)).toBe(true);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      capture('app_opened');
      await flush();
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).batch[0].properties.$set_once.initial_mode).toBeUndefined();

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      stageEvent('fight_ended', { mode: 'adventure', level_id: '1-2', outcome: 'won', duration_ms: 20_000 }, { profileDelta: { mode: 'adventure', outcome: 'won', durationMs: 20_000 } });
      commitStagedEvent('done', false);
      await flush();
      expect(JSON.parse(fetchMock.mock.calls[1][1].body).batch[0].properties.$set_once.initial_mode).toBe('adventure');

      fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });
      capture('retry_429');
      await flush();
      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toHaveLength(1);
      fetchMock.mockResolvedValueOnce({ ok: false, status: 408 });
      await flush();
      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toHaveLength(1);

      let resolveFirstPost!: (res: { ok: boolean; status: number }) => void;
      fetchMock.mockImplementationOnce(() => new Promise(r => { resolveFirstPost = r; }));
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      const flushPromise = flush();
      capture('queued_mid_flush');
      resolveFirstPost({ ok: true, status: 200 });
      await flushPromise;

      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toEqual([]);
      const lastBatch = JSON.parse(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1].body).batch;
      expect(lastBatch.some((e: { event: string }) => e.event === 'queued_mid_flush')).toBe(true);
    });
  });
});

describe('BUGFIX coop-net: Feedback store, composer, context & deck', () => {
  const origFetch = globalThis.fetch;
  beforeEach(() => {
    mockStorageMap.clear();
    __resetFeedbackStoreForTests();
    globalThis.fetch = jest.fn(() => Promise.resolve(makeJsonResponse({}, 503))) as unknown as typeof fetch;
  });
  afterEach(() => { globalThis.fetch = origFetch; });

  it('BUG-NET-23: same-ms save + clear does not resurrect deleted entry, flushes are serialized, and array storage is ignored', async () => {
    mockStorageMap.set('trioevo_item_feedback_entries_v1', '[]');
    mockStorageMap.set('trioevo_item_feedback_pending_v1', '[]');
    expect(getFeedbackSnapshot()).toMatchObject({ entriesByKey: {}, pendingCount: 0 });

    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    let resolvePost!: (res: Response) => void;
    const calls: { method: string; url: string }[] = [];
    const fetchImpl = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const [url, method] = [String(input), init?.method ?? 'GET'];
      calls.push({ method, url });
      if (url.includes('/social/profile')) return Promise.resolve(profileResp({ playerId: 'p-fb', displayName: 'FB', friendCode: 'FB1234', token: 'tok-fb' }));
      if (method === 'POST' && url.endsWith('/feedback')) return new Promise<Response>(r => { resolvePost = r; });
      return Promise.resolve(makeJsonResponse(method === 'DELETE' ? { removed: true } : {}));
    }) as unknown as typeof fetch;

    try {
      const opts = { fetchImpl, serverBaseUrl: 'https://worker.test' };
      saveItemFeedback({ targetType: 'weapon', targetId: 'blast-powder', verdict: 'love', tags: [], note: 'Boom' }, opts);
      await waitFor(() => expect(resolvePost).toBeDefined());
      clearItemFeedback('weapon', 'blast-powder', opts);
      expect(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']).toBeUndefined();

      resolvePost(makeJsonResponse({ created: true, entry: makeFeedbackEntry() }, 201));
      await flushPendingFeedback(opts);
      expect(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']).toBeUndefined();
      expect(getFeedbackSnapshot().pendingCount).toBe(0);
      expect(calls.filter(c => c.method === 'POST' && c.url.endsWith('/feedback'))).toHaveLength(1);
      expect(calls.filter(c => c.method === 'DELETE')).toHaveLength(1);
    } finally { nowSpy.mockRestore(); }
  });

  it('BUG-NET-24: FeedbackComposer keeps "Saved ✓" visible after Save and preserves dirty user drafts across background sync updates', () => {
    const Harness: React.FC = () => {
      const [existing, setExisting] = React.useState(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']);
      return el(View, null,
        el(FeedbackComposer, { targetType: 'weapon', targetId: 'blast-powder', existing, onSaved: setExisting }),
        el(TouchableOpacity, {
          testID: 'simulate-bg-sync',
          onPress: () => setExisting(makeFeedbackEntry({ id: 'srv-sync', playerId: 'p1', playerCode: 'TRIO-1', authorName: 'Tester', verdict: 'ok', tags: ['hard_to_read'], note: 'Old server note', createdAt: 100, updatedAt: 999_999 }) as never),
        }, el(Text, null, 'Sync')),
      );
    };

    const view = render(el(Harness));
    fireEvent.press(view.getByTestId('feedback-verdict-love'));
    fireEvent.changeText(view.getByTestId('feedback-note-input'), 'Feels snappy!');
    fireEvent.press(view.getByTestId('feedback-save-btn'));
    expect(view.getByText('Saved ✓')).toBeTruthy();

    fireEvent.changeText(view.getByTestId('feedback-note-input'), 'Work in progress draft...');
    fireEvent.press(view.getByTestId('simulate-bg-sync'));
    expect(view.getByTestId('feedback-note-input').props.value).toBe('Work in progress draft...');
  });

  it('BUG-NET-25: FeedbackDeckScreen reacts to prop changes', () => {
    const deckView = render(el(FeedbackDeckScreen, { initialType: 'weapon', onClose: jest.fn() }));
    expect(deckView.getByTestId('feedback-tab-weapon').props.accessibilityState?.selected).toBe(true);
    deckView.rerender(el(FeedbackDeckScreen, { initialType: 'fighter', onClose: jest.fn() }));
    expect(deckView.getByTestId('feedback-tab-fighter').props.accessibilityState?.selected).toBe(true);
  });

  it('BUG-NET-27 (RT-02): corrupted null/non-object entries inside feedback MMKV JSON are stripped without crashing FeedbackDeckScreen', () => {
    __resetFeedbackStoreForTests();
    mockStorageMap.set('trioevo_item_feedback_entries_v1', JSON.stringify({
      'weapon:blast-powder': null, 'weapon:broken': { notValid: true },
      'weapon:flint-spark': { id: 'ok-1', targetType: 'weapon', targetId: 'flint-spark', targetName: 'Flint Spark', playerId: 'p1', playerCode: 'TRIO-1', authorName: 'Mom', verdict: 'love', status: 'addressed', createdAt: 1, updatedAt: 2 },
    }));
    mockStorageMap.set('trioevo_item_feedback_pending_v1', JSON.stringify({ bad: null, nope: { kind: 'bogus' } }));

    const snap = getFeedbackSnapshot();
    expect(Object.keys(snap.entriesByKey)).toEqual(['weapon:flint-spark']);
    expect(snap.entriesByKey['weapon:flint-spark'].tags).toEqual([]);
    expect(snap.pendingCount).toBe(0);
    expect(() => render(el(FeedbackDeckScreen, { initialType: 'weapon', onClose: jest.fn() }))).not.toThrow();
  });

  it('BUG-NET-28 (RT-03): AnalyticsDashboard header subtitle renders cleanly with shrinkable container styles for narrow viewports', () => {
    const subtitle = render(el(AnalyticsDashboard, { initialSource: 'simulated' })).getByText(/Stage:/i);
    expect(subtitle.props.style).toMatchObject({ flexShrink: 1 });
  });
});
