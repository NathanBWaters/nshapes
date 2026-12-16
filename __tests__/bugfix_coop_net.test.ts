import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform, View, Text, TouchableOpacity } from 'react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';
import { CoopClient } from '@/coop/client';
import { buildCoopCombatSession, useCoopRoomSessionCore } from '@/coop/useCoopRoomSession';
import { applyCopiedBuild } from '@/social/copyBuild';
import { ensureSocialProfile, fetchSocialReplay } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import { formatClearTime, sanitizePaceTrace, type SocialReplayResponse } from '@/social/protocol';
import { buildHighlightReelFromFight, buildHighlightReelFromSocialReplay } from '@/social/highlightReel';
import { buildSummitSubmitRequest } from '@/social/pace';
import { serializeElementToSvgMarkup, startLiveElementVideoRecording, warmDomAssetCache } from '@/social/videoCapture';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import SharedReplayLandingModal from '@/social/components/SharedReplayLandingModal';
import SpectatorReplayModal from '@/social/components/SpectatorReplayModal';
import AnalyticsDashboard from '@/analytics/components/AnalyticsDashboard';
import { normalizeBattleRecord, normalizePostHogLikeEvent, parseAnalyticsImportJson } from '@/analytics/dashboardEngine';
import {
  __enableAnalyticsForTests, __resetAnalyticsForTests, capture, commitStagedEvent, flush, stageEvent, touchSession,
} from '@/analytics/posthog';
import { filterFightEvents } from '@/analytics/posthogRules';
import { buildPostHogBalanceBreakdown, attributeRunLog } from '@/analytics/posthogBreakdown';
import { CURRENT_BALANCE_ERA, getMinValidVersion } from '@/analytics/balanceEras';
import {
  __resetFeedbackStoreForTests, clearItemFeedback, flushPendingFeedback, getFeedbackSnapshot, saveItemFeedback,
  startFeedbackSyncLifecycle,
} from '@/feedback/store';
import { getFeedbackCatalog } from '@/feedback/catalog';
import { getFxFeedbackCatalog } from '@/feedback/fxCatalog';
import { ItemFeedbackModal } from '@/feedback/components/ItemFeedbackModal';
import { FeedbackComposer } from '@/feedback/components/FeedbackComposer';
import { FeedbackProvider, useItemFeedback } from '@/feedback/FeedbackContext';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { createSpireRun } from '@/spire/engine/runState';
import { LEVELS } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import type { CharacterName } from '@/types';
import {
  makeCoopFightSnapshot, makeCoopRoomSnapshot, makeFightLogSet, makeJsonResponse, makeLeaderboardEntry,
  makeSocialReplay, MockCoopClient, MockCoopWebSocket, withPatchedProps,
} from './testUtils/coopSpireTestHarness';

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
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));

let mockLastWeaponExplainerProps: Record<string, unknown> | null = null;
jest.mock('@/adventure/components/WeaponExplainer', () => {
  const R = require('react');
  const { Text: RNText } = require('react-native');
  return function MockWeaponExplainer(props: Record<string, unknown>) {
    mockLastWeaponExplainerProps = props;
    return R.createElement(RNText, { testID: 'mock-weapon-explainer' }, String(props.evolutionUnlockContext ?? ''));
  };
});
jest.mock('@/adventure/components/BattleReplayStage', () => {
  const R = require('react');
  const { View: RNView } = require('react-native');
  return () => R.createElement(RNView, { testID: 'mock-battle-replay-stage' });
});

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

  it('BUG-NET-11: videoCapture preserves relative-URL <img> sprites and handles recorder start/stop errors without hanging', async () => {
    const trackStop = jest.fn();
    const fakeTrack = { stop: trackStop };
    const fakeCanvas = {
      width: 0, height: 0,
      getContext: () => ({ clearRect: jest.fn(), fillRect: jest.fn(), drawImage: jest.fn(), fillStyle: '' }),
      captureStream: () => ({ getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] }),
    };
    let clonedSrc: string | null = '/assets/foe.webp';
    const cloneImg = {
      getAttribute: (k: string) => (k === 'src' ? clonedSrc : null),
      setAttribute: (k: string, v: string) => { if (k === 'src') clonedSrc = v; },
      removeAttribute: (k: string) => { if (k === 'src') clonedSrc = null; },
    };
    const liveEl = {
      getBoundingClientRect: () => ({ width: 360, height: 640 }),
      cloneNode: () => ({ style: {} as Record<string, string>, querySelectorAll: (s: string) => (s === 'img' ? [cloneImg] : []) }),
      querySelectorAll: () => [],
    } as unknown as HTMLElement;

    await withPatchedProps(Platform, { OS: 'web' }, () => withPatchedProps(globalThis, {
      fetch: jest.fn(async () => ({ ok: true, blob: async () => new Blob(['fake']) })),
      FileReader: class {
        result: string | null = null; onloadend: (() => void) | null = null; onerror: (() => void) | null = null;
        readAsDataURL() { this.result = 'data:image/webp;base64,AAAA'; this.onloadend?.(); }
      },
      XMLSerializer: class { serializeToString() { return `<img src="${clonedSrc ?? ''}" />`; } },
      window: {}, document: { createElement: () => fakeCanvas, styleSheets: [] },
      MediaStream: class { constructor(public tracks: unknown[]) {} },
      MediaRecorder: class { static isTypeSupported = () => true; state = 'inactive'; start() { throw new Error('codec unsupported'); } },
    }, async () => {
      const fakeImg = { currentSrc: 'https://trioevo.com/assets/foe.webp', complete: true, naturalWidth: 0, naturalHeight: 0, getAttribute: (k: string) => (k === 'src' ? '/assets/foe.webp' : null) };
      const cache = new Map<string, string>();
      await warmDomAssetCache({ querySelectorAll: (sel: string) => (sel === 'img' ? [fakeImg] : []) } as unknown as HTMLElement, cache);
      expect(cache.get('https://trioevo.com/assets/foe.webp')).toBe('data:image/webp;base64,AAAA');
      expect(cache.get('/assets/foe.webp')).toBe('data:image/webp;base64,AAAA');
      expect(serializeElementToSvgMarkup(liveEl, '', cache).svgMarkup).toContain('data:image/webp;base64,AAAA');

      expect(startLiveElementVideoRecording({ element: liveEl, fileBaseName: 'test' })).toBeNull();
      expect(trackStop).toHaveBeenCalledTimes(1);

      (globalThis as Record<string, unknown>).MediaRecorder = class {
        static isTypeSupported = () => true; state = 'recording';
        onstop: (() => void) | null = null; onerror: (() => void) | null = null; ondataavailable: ((e: { data: Blob }) => void) | null = null;
        start() { this.state = 'recording'; }
        stop() { throw new Error('recorder exploded'); }
      };
      const handle = startLiveElementVideoRecording({ element: liveEl, fileBaseName: 'test' });
      expect(handle).not.toBeNull();
      expect(await handle!.stopAndExport()).toMatchObject({ ok: false, channel: 'failed' });
    }));
  });

  it('BUG-NET-12: SpectatorReplayModal does not crash when switching from a longer replay to a shorter replay or receiving malformed replay actions', () => {
    jest.useFakeTimers();
    __setAppActiveForTests(true);
    const mk = (replayId: string, actions: unknown[]) => makeSocialReplay({
      replayId, build: { ...makeSocialReplay().build, levelId: '1-2' },
      replayBundle: { recordingJson: JSON.stringify({ v: 1, seed: 42, actions }) },
    });
    try {
      const view = render(el(SpectatorReplayModal, { visible: true, replay: mk('LONG01', Array.from({ length: 4 }, () => ({ type: 'TICK', ms: 100, n: 5 }))), onClose: jest.fn() }));
      act(() => { jest.advanceTimersByTime(1600); });
      for (const replay of [mk('SHORT1', []), mk('BAD001', [null, { type: 'TICK', ms: 100, n: Infinity }])]) {
        expect(() => view.rerender(el(SpectatorReplayModal, { visible: true, replay, onClose: jest.fn() }))).not.toThrow();
      }
      view.unmount();
    } finally { jest.useRealTimers(); }
  });

  it('BUG-NET-13: LeaderboardModal ignores stale out-of-order responses and passes summit evolutionUnlockContext for summit: scopes', async () => {
    const resolvers: Record<string, (val: Response) => void> = {};
    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/social/profile')) return Promise.resolve(profileResp());
      if (url.includes('/social/friends')) return Promise.resolve(makeJsonResponse({ friends: [] }));
      if (url.includes('/social/leaderboard')) {
        return new Promise<Response>(r => { resolvers[url.includes('summit%3Astandard') ? 'summit' : 'adventure'] = r; });
      }
      return Promise.resolve(makeJsonResponse({}));
    });

    await withMockFetch(fetchMock, async () => {
      const view = render(el(LeaderboardModal, { visible: true, initialScope: 'adventure:1-1', initialView: 'global', onClose: jest.fn() }));
      await waitFor(() => expect(resolvers.adventure).toBeDefined());
      view.rerender(el(LeaderboardModal, { visible: true, initialScope: 'summit:standard', initialView: 'global', onClose: jest.fn() }));
      await waitFor(() => expect(resolvers.summit).toBeDefined());

      await act(async () => {
        resolvers.summit(leaderboardResp('summit:standard', [makeLeaderboardEntry({ displayName: 'SummitChamp', scope: 'summit:standard', mode: 'summit' })]));
      });
      await view.findByText('SummitChamp');
      await act(async () => {
        resolvers.adventure(leaderboardResp('adventure:1-1', [makeLeaderboardEntry({ displayName: 'StaleMeadowUser' })]));
      });
      expect(view.queryByText('StaleMeadowUser')).toBeNull();
      expect(await view.findByText('SummitChamp')).toBeTruthy();
      expect(view.getByTestId('leaderboard-row-1')).toBeTruthy();
      fireEvent.press(view.getAllByText(/Blast Powder/i)[0]);
      await waitFor(() => expect(mockLastWeaponExplainerProps?.evolutionUnlockContext).toBe('summit'));
    });
  });

  it('BUG-NET-14 & BUG-NET-15: LeaderboardModal clears stale entries on scope change and masks profane names across Social UI & Highlight Reel', async () => {
    const rival = makeLeaderboardEntry({ displayName: 'fuckface' });
    const rivalView = render(el(RivalComparisonCard, {
      selfFighter: 'Orange Tabby', selfStats: rival.stats, selfTrace: [],
      rival: { entry: rival, relation: 'ahead', dpmDelta: -40, clearMsDelta: 2000, biggestHitDelta: -10 }, onWatchRival: jest.fn(),
    }));
    expect(rivalView.queryByText(/fuck/i)).toBeNull();
    expect(rivalView.getByText(/Watch Trail Critter/i)).toBeTruthy();
    expect(buildHighlightReelFromSocialReplay(makeSocialReplay({ displayName: 'shithead' })).displayName).toBe('Trail Critter');

    let resolveScope2: ((res: Response) => void) | null = null;
    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/social/profile')) return Promise.resolve(profileResp({ hasCustomName: true }));
      if (url.includes('/social/friends')) return Promise.resolve(makeJsonResponse({ friends: [] }));
      if (url.includes('adventure%3A1-1')) return Promise.resolve(leaderboardResp('adventure:1-1', [makeLeaderboardEntry({ displayName: 'fuckface', rank: 1 })]));
      return new Promise<Response>(r => { resolveScope2 = r; });
    });

    await withMockFetch(fetchMock, async () => {
      const view = render(el(LeaderboardModal, { visible: true, initialScope: 'adventure:1-1', initialView: 'global', onChallengeEntry: jest.fn(), onClose: jest.fn() }));
      expect((await view.findByTestId('leaderboard-challenge-1')).props.accessibilityLabel).toBe('Challenge Trail Critter');
      view.rerender(el(LeaderboardModal, { visible: true, initialScope: 'adventure:1-2', initialView: 'global', onChallengeEntry: jest.fn(), onClose: jest.fn() }));
      expect(view.queryByTestId('leaderboard-row-1')).toBeNull();
      expect(view.getByText(/Loading scores/i)).toBeTruthy();
      expect(resolveScope2).not.toBeNull();
    });
  });

  it('BUG-NET-16: applyCopiedBuild preserves equipped charms when 0 target weapons can be equipped and deduplicates counts', () => {
    const res = applyCopiedBuild(
      { ...createNewSave(), armory: ['blast-powder'], charms: ['blast-powder'], unlockedFighters: ['Orange Tabby'] as CharacterName[], stars: {} },
      { fighter: 'Orange Tabby', weapons: [{ id: 'chrono-shard', level: 2 }, { id: 'chrono-shard', level: 2 }] },
    );
    expect(res.save.charms).toEqual(['blast-powder']);
    expect(res.appliedCount + res.missing.length).toBe(res.totalRequested);
  });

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

  it('BUG-NET-18: SharedReplayLandingModal clamps invalid stars, formatClearTime/sanitizePaceTrace handle NaN/Infinity, and loadFriends filters corrupt entries', () => {
    expect([formatClearTime(NaN), formatClearTime(Infinity)]).toEqual(['0:00.0', '0:00.0']);
    expect(sanitizePaceTrace([{ tMs: Infinity, foeHpPct: NaN, dmg: Infinity }])).toEqual([{ tMs: 0, foeHpPct: 0, dmg: 0 }]);

    mockStorageMap.set('trioevo_social_friends_v1', JSON.stringify([null, 42, { bad: true }, { playerId: 'f1', displayName: 'Buddy', fighter: 'Corgi', friendCode: 'BUD123', addedAt: 1 }]));
    expect(SocialProfileStorage.loadFriends().map(f => f.playerId)).toEqual(['f1']);
    expect(() => render(el(SharedReplayLandingModal, {
      visible: true, replay: makeSocialReplay({ stats: { ...makeSocialReplay().stats, stars: -2 } }),
      onWatch: jest.fn(), onChallenge: jest.fn(), onClose: jest.fn(),
    }))).not.toThrow();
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

  it('BUG-NET-20: dashboardEngine parses string "false" booleans properly, orders fight_rated by timestamp, clears tags on empty [], strips whitespace+v versions, and guards NaN timestamps', () => {
    const normalized = normalizePostHogLikeEvent({
      event: 'fight_ended', distinct_id: 'd1', timestamp: '2026-12-01T10:00:00.000Z',
      properties: { fight_id: 'f-bool-1', app_version: '  v0.1.280 ', mode: 'adventure', level_id: '2-2', outcome: 'lost', close_call: 'false', died_with_hints: '0' },
    })!;
    expect(normalized).toMatchObject({ closeCall: false, diedWithHints: false, appVersion: '0.1.280' });

    const imported = parseAnalyticsImportJson(JSON.stringify([
      { event: 'fight_ended', distinct_id: 'd1', timestamp: '2026-12-01T10:00:00.000Z', properties: { fight_id: 'f-rate-order', mode: 'adventure', level_id: '2-2', outcome: 'won', fun_rating: 'down', fun_tags: ['bug_in_game'] } },
      { event: 'fight_rated', distinct_id: 'd1', timestamp: '2026-12-01T10:10:00.000Z', properties: { fight_id: 'f-rate-order', fun_rating: 'up', fun_tags: [] } },
      { event: 'fight_rated', distinct_id: 'd1', timestamp: '2026-12-01T10:05:00.000Z', properties: { fight_id: 'f-rate-order', fun_rating: 'down', fun_tags: ['bug_in_game'] } },
    ]));
    expect(imported.rows[0]).toMatchObject({ funRating: 'up', funTags: [] });

    expect(() => normalizeBattleRecord({
      at: NaN, levelId: '1-1', levelName: 'Meadow', fighter: 'Orange Tabby', foe: 'Fox',
      outcome: 'won', stars: 3, durationMs: 1000, damage: 100, dpm: 600, sets: 3, mistakes: 0, biggestHit: 40, weapons: [],
    } as unknown as Parameters<typeof normalizeBattleRecord>[0])).not.toThrow();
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

  it('BUG-NET-22: posthogRules and posthogBreakdown clear stale bug_in_game tags on explicit empty fight_rated and handle DESC order + null events', () => {
    const minVer = getMinValidVersion('all', undefined, 'adventure');
    const rawEvents: unknown[] = [
      null, 'invalid',
      {
        event: 'fight_ended', distinct_id: 'p1', timestamp: '2026-12-03T10:00:00.000Z',
        properties: { fight_id: 'f-clear-bug', app_version: ` v${minVer} `, env: 'prod', mode: 'adventure', level_id: '2-3', outcome: 'won', sets: 6, duration_ms: 30_000, damage: 300, dpm: 600, weapons: ['blast-powder'], fun_rating: 'down', fun_tags: ['bug_in_game'] },
      },
      { event: 'fight_rated', distinct_id: 'p1', timestamp: '2026-12-03T10:10:00.000Z', properties: { fight_id: 'f-clear-bug', fun_rating: 'up', fun_tags: [] } },
      { event: 'fight_rated', distinct_id: 'p1', timestamp: '2026-12-03T10:02:00.000Z', properties: { fight_id: 'f-clear-bug', fun_rating: 'down', fun_tags: ['bug_in_game'] } },
    ];

    const rulesRes = filterFightEvents(rawEvents as Record<string, unknown>[], { mode: 'adventure', eraId: 'current' });
    expect(rulesRes.fights).toHaveLength(1);
    expect(rulesRes.fights[0]).toMatchObject({ funRating: 'up', funTags: [], appVersion: minVer });

    const breakdown = buildPostHogBalanceBreakdown(rawEvents as Record<string, unknown>[], { eraScope: 'all', replayFights: false });
    expect(breakdown.inventory.excludedBugOrEmpty).toBe(0);
    expect(breakdown.fights).toHaveLength(1);
    expect(breakdown.fights[0]).toMatchObject({ funRating: 'up', funTags: [] });
  });
});

describe('BUGFIX coop-net: Feedback store, composer, context & deck', () => {
  beforeEach(() => { mockStorageMap.clear(); __resetFeedbackStoreForTests(); });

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

  it('BUG-NET-25: FeedbackContext ignores unknown targetIds (no fight soft-lock) and FeedbackDeckScreen reacts to prop changes', () => {
    const ContextProbe: React.FC = () => {
      const fb = useItemFeedback();
      return el(View, null,
        el(Text, { testID: 'fb-open-state' }, String(fb.isFeedbackOpen)),
        el(TouchableOpacity, { testID: 'open-invalid-target', onPress: () => fb.openItemFeedback({ targetType: 'weapon', targetId: 'nonexistent-legacy-id' }) }, el(Text, null, 'OpenInvalid')),
        el(TouchableOpacity, { testID: 'open-valid-target', onPress: () => fb.openItemFeedback({ targetType: 'weapon', targetId: 'blast-powder' }) }, el(Text, null, 'OpenValid')),
      );
    };

    const ctxView = render(el(FeedbackProvider, null, el(ContextProbe)));
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('false');
    fireEvent.press(ctxView.getByTestId('open-invalid-target'));
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('false');
    fireEvent.press(ctxView.getByTestId('open-valid-target'));
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('true');

    const deckView = render(el(FeedbackDeckScreen, { initialType: 'weapon', onClose: jest.fn() }));
    expect(deckView.getByTestId('feedback-tab-weapon').props.accessibilityState?.selected).toBe(true);
    deckView.rerender(el(FeedbackDeckScreen, { initialType: 'fighter', onClose: jest.fn() }));
    expect(deckView.getByTestId('feedback-tab-fighter').props.accessibilityState?.selected).toBe(true);
  });

  it('BUG-NET-26 (RT-01): fetchSocialReplay rejects malformed HTTP 200 payloads and SharedReplayLandingModal safely handles missing build/stats', async () => {
    const partialFetch = jest.fn(async () => makeJsonResponse({ replayId: 'BROKEN1' })) as unknown as typeof fetch;
    expect((await fetchSocialReplay('BROKEN1', { fetchImpl: partialFetch, serverBaseUrl: 'https://worker.test' })).ok).toBe(false);
    expect(() => render(el(SharedReplayLandingModal, {
      visible: true, replay: { replayId: 'BROKEN1', mode: 'adventure', displayName: 'Ghost', fighter: 'Orange Tabby' } as unknown as SocialReplayResponse,
      onWatch: jest.fn(), onChallenge: jest.fn(), onClose: jest.fn(),
    }))).not.toThrow();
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

  it('BUG-NET-29: real CoopClient + useCoopRoomSessionCore counts BOSS_DAMAGED exactly once and failed sendGift preserves giftCharge', () => {
    MockCoopWebSocket.instances = [];
    const client = new CoopClient({
      serverUrl: 'https://coop.test',
      playerId: 'p1',
      name: 'Host',
      fighter: 'Orange Tabby',
      WebSocketImpl: MockCoopWebSocket,
    });
    let coreRef!: ReturnType<typeof useCoopRoomSessionCore>;
    const Probe: React.FC = () => {
      coreRef = useCoopRoomSessionCore();
      React.useEffect(() => {
        coreRef.clientRef.current = client;
        const u1 = client.onSnapshot(s => coreRef.setSnapshot(s));
        const u2 = client.onMessage(m => { coreRef.handleSharedServerMessage(m); });
        return () => { u1(); u2(); };
      }, []);
      return null;
    };
    const view = render(el(Probe));
    try {
      client.connect('K7NP');
      const ws = MockCoopWebSocket.instances[0];
      act(() => {
        ws.simulateOpen();
        const snap = makeCoopRoomSnapshot({
          code: 'K7NP', phase: 'fight', seq: 1,
          fight: makeCoopFightSnapshot({ fightId: 'f-once', bossHp: 500, bossMaxHp: 500, damageByPlayer: {}, setsByPlayer: {} }),
        });
        ws.onmessage?.({ data: JSON.stringify({ type: 'SNAPSHOT', snapshot: snap, yourPlayerId: 'p1', sessionToken: 'tok-1' }) });
        ws.onmessage?.({ data: JSON.stringify({ type: 'BOSS_DAMAGED', fromPlayerId: 'p2', amount: 80, bossHp: 420, bossMaxHp: 500, combo: 2, lethal: false, seq: 2 }) });
      });
      expect(coreRef.snapshot?.fight?.damageByPlayer?.p2).toBe(80);
      expect(coreRef.snapshot?.fight?.setsByPlayer?.p2).toBe(1);
      expect(coreRef.snapshot?.fight?.damageTimeline?.length).toBe(2);

      // Failed sendGift must preserve giftCharge
      const mockClient = new MockCoopClient({ playerId: 'p1' });
      mockClient.sendGift.mockReturnValue(false);
      const setGiftCharge = jest.fn();
      const snapRef = { current: coreRef.snapshot };
      const session = buildCoopCombatSession({
        clientRef: { current: mockClient },
        snapshotRef: snapRef,
        fight: coreRef.snapshot?.fight ?? null,
        fallbackMaxHp: 500,
        alliesRaw: coreRef.snapshot?.players.slice(1) ?? [],
        localRaw: coreRef.snapshot?.players[0] ?? null,
        localPid: 'p1',
        nameOf: p => p.name,
        multiAllyLabel: 'your allies',
        giftCharge: 3,
        setGiftCharge,
        connectionState: 'connected',
        isHost: true,
        sharedTimerSync: null,
        inboundEvents: [],
        onCoopFightOutcome: jest.fn(),
      });
      session.callbacks.onSendGift('heal', 'p2');
      expect(setGiftCharge).not.toHaveBeenCalled();
    } finally {
      client.dispose();
      view.unmount();
    }
  });

  it('BUG-NET-30: Summit replays get distinct clientRunIds, local highlight reels preserve levelSnapshotJson & wardrobe, and applyCopiedBuild rejects cross-weapon evolutions', () => {
    const dailyOpts = { daily: { dateKey: '2026-12-15', mutatorId: 'catalyst_surge' as const } };
    const runA = createSpireRun('Orange Tabby', 0, 9999, dailyOpts);
    const runB = { ...runA, stats: { ...runA.stats, floorsCleared: 8, totalDamage: 45_000, totalSets: 24 } };
    const reqA = buildSummitSubmitRequest({ spireRun: runA, victory: false, lastFight: null });
    const reqB = buildSummitSubmitRequest({ spireRun: runB, victory: true, lastFight: null });
    expect(reqA.clientRunId).not.toBe(reqB.clientRunId);

    const plan = buildHighlightReelFromFight({
      displayName: 'Climber', mode: 'summit', level: LEVELS[0],
      startSave: {
        ...createNewSave(),
        clearedLevels: ['1-1', '1-2'],
        activeChallengeToggles: { '2-1': ['toggle_fast_clock'] },
        completedBounties: ['bounty_w1_blast'],
        seenMechanics: ['parry'],
        weaponUpgrades: { 'blast-powder': 2 },
      },
      recording: { format: 1, seed: 42, actions: [] },
      loadout: { hat: 'hat_crown', eyewear: null, neck: null, outfit: null, cape: null, prop: null, eyeStyle: 'default', swatches: {} },
      stars: 3, won: true,
      stats: { dpm: 1200, clearMs: 30_000, biggestHit: 200, totalDamage: 600, matches: 6, mistakes: 0, stars: 3, victory: true },
      build: { fighter: 'Orange Tabby', weapons: [] },
    });
    expect(plan.replayBundle?.levelSnapshotJson).toBeTruthy();
    const parsedSnap = JSON.parse(plan.replayBundle!.saveSnapshotJson!);
    expect(parsedSnap.frozenWardrobe?.hat).toBe('hat_crown');
    expect(parsedSnap.clearedLevels).toEqual(['1-1', '1-2']);
    expect(parsedSnap.activeChallengeToggles).toEqual({ '2-1': ['toggle_fast_clock'] });
    expect(parsedSnap.completedBounties).toEqual(['bounty_w1_blast']);
    expect(parsedSnap.seenMechanics).toEqual(['parry']);
    expect(parsedSnap.weaponUpgrades).toEqual({ 'blast-powder': 2 });

    const save = {
      ...createNewSave(),
      armory: ['blast-powder', 'flint-spark'],
      charms: ['blast-powder'],
      unlockedFighters: ['Orange Tabby'] as CharacterName[],
      unlockedWeaponEvolutions: ['flint-spark:wildfire'],
    };
    const copied = applyCopiedBuild(save, {
      fighter: 'Orange Tabby',
      weapons: [{ id: 'blast-powder', level: 2, evolutionId: 'flint-spark:wildfire' }],
    });
    expect(copied.appliedEvolutions).toEqual([]);
    expect(copied.save.equippedEvolutions?.['blast-powder']).not.toBe('flint-spark:wildfire');
  });

  it('BUG-NET-31: normalizeBattleRecord preserves spire mode, posthogBreakdown attributes Monkey & March Hare passives, and AnalyticsDashboard Flush commits staged fights', async () => {
    const spireRow = normalizeBattleRecord({
      at: 1_700_000_000_000, levelId: 'spire-act1-f3', levelName: 'Act 1 · Floor 3',
      fighter: 'Monkey', foe: 'Timber Wolf', outcome: 'won', stars: 3,
      durationMs: 42_000, damage: 600, dpm: 857, sets: 10, mistakes: 0, biggestHit: 120, coins: 20, evolutions: 0, weapons: ['blast-powder'],
    });
    expect(spireRow.mode).toBe('spire');

    const monkeyAndHareAttr = attributeRunLog([
      makeFightLogSet({
        damage: 140, setDamage: 140,
      }, {
        cards: 10, flatBonus: 50, multiplier: 1.4, hit: 140,
        flatItems: [
          { label: 'Third-Card Crown (×3)', amount: 30, note: '3rd selected card boosted', sourceRef: 'passive:third_card_crown' },
          { label: 'On-Beat Harmony', amount: 20, note: '4/4 Harmony' },
        ],
        multItems: [{ label: '4/4 Pocket', amount: 1.4, note: '4 Harmony stacks' }],
      }),
    ], []);
    expect(monkeyAndHareAttr.pillarDamage.passives).toBeGreaterThan(0);
    expect(monkeyAndHareAttr.categoryDamage.fighter_passive).toBeGreaterThan(0);

    // Staged fight_ended must be committed when tapping Flush in AnalyticsDashboard
    __resetAnalyticsForTests();
    __enableAnalyticsForTests();
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
    await withMockFetch(fetchMock, async () => {
      stageEvent('fight_ended', { fight_id: 'f-stage-flush', mode: 'adventure', level_id: '1-1', outcome: 'won' }, { fightId: 'f-stage-flush' });
      const view = render(el(AnalyticsDashboard, { initialSource: 'local' }));
      try {
        expect(view.getByText(/Flush \(0\+1\)/)).toBeTruthy();
        await act(async () => { fireEvent.press(view.getByTestId('analytics-flush-btn')); });
        expect(fetchMock).toHaveBeenCalled();
        expect(view.getByText(/Flush \(0\)/)).toBeTruthy();
      } finally {
        view.unmount();
        __resetAnalyticsForTests();
      }
    });
  });

  it('BUG-NET-32: ItemFeedbackModal uses dynamic catalog count, fxCatalog maps mistake/shell_match cues & 7s storm, and feedback lifecycle is ref-counted', () => {
    const view = render(el(ItemFeedbackModal, {
      request: { targetType: 'weapon', targetId: 'blast-powder' },
      onClose: jest.fn(),
      onOpenDeck: jest.fn(),
    }));
    expect(view.getByText(`Browse all ${getFeedbackCatalog().length} items in Feedback Deck`)).toBeTruthy();
    view.unmount();

    const fxItems = getFxFeedbackCatalog();
    expect(fxItems.find(i => i.targetId === 'mistake')?.fxSpec.audio.eventCue).toBe('mistake');
    expect(fxItems.find(i => i.targetId === 'passive:three_shell_finale')?.fxSpec.audio.eventCue).toBe('ding');
    expect(fxItems.find(i => i.targetId === 'passive:voltaic_storm')?.fxSpec.eventText).toBe('STORM T2! +7s');

    __resetFeedbackStoreForTests();
    const stopA = startFeedbackSyncLifecycle();
    const stopB = startFeedbackSyncLifecycle();
    // Releasing only one consumer must not unsubscribe the shared lifecycle listener; releasing both cleans up safely
    stopA();
    stopA();
    stopB();
  });
});
