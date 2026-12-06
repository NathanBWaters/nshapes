import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform, View, Text, TouchableOpacity } from 'react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';
import { CoopClient, type CoopWebSocketLike } from '@/coop/client';
import { applyCopiedBuild } from '@/social/copyBuild';
import { ensureSocialProfile, fetchSocialReplay } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import {
  formatClearTime,
  sanitizePaceTrace,
  type SocialLeaderboardEntry,
  type SocialReplayResponse,
} from '@/social/protocol';
import { buildHighlightReelFromSocialReplay } from '@/social/highlightReel';
import {
  serializeElementToSvgMarkup,
  startLiveElementVideoRecording,
  warmDomAssetCache,
} from '@/social/videoCapture';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import SharedReplayLandingModal from '@/social/components/SharedReplayLandingModal';
import SpectatorReplayModal from '@/social/components/SpectatorReplayModal';
import AnalyticsDashboard from '@/analytics/components/AnalyticsDashboard';
import {
  normalizeBattleRecord,
  normalizePostHogLikeEvent,
  parseAnalyticsImportJson,
} from '@/analytics/dashboardEngine';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  capture,
  flush,
  stageEvent,
  commitStagedEvent,
  touchSession,
} from '@/analytics/posthog';
import { filterFightEvents } from '@/analytics/posthogRules';
import { buildPostHogBalanceBreakdown } from '@/analytics/posthogBreakdown';
import { CURRENT_BALANCE_ERA, getMinValidVersion } from '@/analytics/balanceEras';
import {
  __resetFeedbackStoreForTests,
  clearItemFeedback,
  flushPendingFeedback,
  getFeedbackSnapshot,
  saveItemFeedback,
} from '@/feedback/store';
import { FeedbackComposer } from '@/feedback/components/FeedbackComposer';
import { FeedbackProvider, useItemFeedback } from '@/feedback/FeedbackContext';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { createNewSave } from '@/adventure/progress';
import { SKILL_NODES } from '@/adventure/data/skillTrees';
import type { CharacterName } from '@/types';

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

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Text: 'Text',
  TSpan: 'TSpan',
  TextPath: 'TextPath',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Pattern: 'Pattern',
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaInsetsContext: ReactActual.createContext({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
    SafeAreaView: RNView,
  };
});

jest.mock('@/audio', () => ({ sfx: jest.fn(), band: { play: jest.fn() } }));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(RNText, null, name);
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) =>
      ReactActual.createElement(RNText, null, character),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) =>
      ReactActual.createElement(RNText, null, weapon.name),
  };
});

let mockLastWeaponExplainerProps: Record<string, unknown> | null = null;
jest.mock('@/adventure/components/WeaponExplainer', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return function MockWeaponExplainer(props: Record<string, unknown>) {
    mockLastWeaponExplainerProps = props;
    return ReactActual.createElement(
      RNText,
      { testID: 'mock-weapon-explainer' },
      String(props.evolutionUnlockContext ?? ''),
    );
  };
});

jest.mock('@/adventure/components/BattleReplayStage', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  return function MockBattleReplayStage() {
    return ReactActual.createElement(RNView, { testID: 'mock-battle-replay-stage' });
  };
});

class MockWebSocket implements CoopWebSocketLike {
  static instances: MockWebSocket[] = [];
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  closed = false;

  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
    this.closed = true;
  }
  simulateOpen(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
}

function makeLeaderboardEntry(overrides: Partial<SocialLeaderboardEntry> = {}): SocialLeaderboardEntry {
  return {
    rank: 1,
    replayId: 'REP1234',
    playerId: 'p-1',
    displayName: 'StarRunner',
    fighter: 'Orange Tabby',
    friendCode: 'STR123',
    seed: 42,
    mode: 'adventure',
    scope: 'adventure:1-1',
    stats: {
      dpm: 420,
      clearMs: 32000,
      biggestHit: 88,
      totalDamage: 240,
      matches: 7,
      mistakes: 0,
      stars: 3,
      victory: true,
    },
    build: {
      fighter: 'Orange Tabby',
      weapons: [{ id: 'blast-powder', level: 2 }],
      skillNodes: [],
    },
    paceTrace: [],
    hasRecording: true,
    isFriend: false,
    isSelf: false,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

function makeSocialReplay(overrides: Partial<SocialReplayResponse> = {}): SocialReplayResponse {
  return {
    replayId: 'REP9999',
    playerId: 'p-rival',
    displayName: 'StarRunner',
    fighter: 'Orange Tabby',
    friendCode: 'RIV123',
    seed: 42,
    mode: 'adventure',
    scope: 'adventure:1-1',
    stats: {
      dpm: 500,
      clearMs: 30000,
      biggestHit: 90,
      totalDamage: 250,
      matches: 6,
      mistakes: 0,
      stars: 3,
      victory: true,
    },
    build: {
      fighter: 'Orange Tabby',
      weapons: [{ id: 'blast-powder', level: 2 }],
      skillNodes: [],
      levelId: '1-1',
      levelName: 'Meadow',
    },
    paceTrace: [],
    replayBundle: null,
    createdAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('BUGFIX coop-net: Co-op client lifecycle & socket hygiene', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    MockWebSocket.instances = [];
    __setAppActiveForTests(true);
    resetPerfViolations();
  });

  afterEach(() => {
    jest.useRealTimers();
    __setAppActiveForTests(true);
  });

  it('BUG-NET-10: connect(invalidCode) tears down previous socket & heartbeat, and switching playerId clears sessionToken', () => {
    const client = new CoopClient({
      serverUrl: 'http://127.0.0.1:8787',
      playerId: 'host-1',
      name: 'Tabby',
      fighter: 'Orange Tabby',
      heartbeatMs: 5000,
      WebSocketImpl: MockWebSocket,
    });

    client.connect('K7NP', { sessionToken: 'tok-host-1' });
    const ws1 = MockWebSocket.instances[0];
    ws1.simulateOpen();
    expect(getPerfSnapshot().activeIntervals).toBeGreaterThanOrEqual(1);

    // Connecting with an invalid room code must close ws1 and stop its heartbeat interval!
    client.connect('BAD');
    expect(ws1.closed).toBe(true);
    expect(client.getStatus()).toBe('error');
    expect(getPerfSnapshot().activeIntervals).toBe(0);

    // Reconnecting to same room with a different playerId must NOT carry old player's sessionToken
    client.connect('K7NP', { playerId: 'host-1', sessionToken: 'tok-host-1' });
    expect(client.getSessionToken()).toBe('tok-host-1');
    client.connect('K7NP', { playerId: 'guest-2' });
    expect(client.getSessionToken()).toBeNull();
    expect(MockWebSocket.instances[2].url).not.toContain('sessionToken=tok-host-1');

    client.dispose();
  });
});

describe('BUGFIX coop-net: Social client, copyBuild, moderation, protocol & videoCapture', () => {
  beforeEach(() => {
    mockStorageMap.clear();
    mockLastWeaponExplainerProps = null;
  });

  it('BUG-NET-11: videoCapture preserves relative-URL <img> sprites and handles recorder start/stop errors without hanging', async () => {
    const origFetch = global.fetch;
    const origFileReader = global.FileReader;
    const origDocument = (global as unknown as { document?: unknown }).document;
    const origWindow = (global as unknown as { window?: unknown }).window;
    const origMediaRecorder = (global as unknown as { MediaRecorder?: unknown }).MediaRecorder;
    const origPlatformOs = Platform.OS;

    try {
      (Platform as unknown as { OS: string }).OS = 'web';
      // Simulate browser DOM where img.getAttribute('src') is relative but img.currentSrc is absolute
      const fakeImg = {
        currentSrc: 'https://nshapes.app/assets/foe.webp',
        complete: true,
        naturalWidth: 0,
        naturalHeight: 0,
        getAttribute: (k: string) => (k === 'src' ? '/assets/foe.webp' : null),
      };
      const fakeRoot = {
        querySelectorAll: (sel: string) => (sel === 'img' ? [fakeImg] : []),
      } as unknown as HTMLElement;

      (global as unknown as { fetch: typeof fetch }).fetch = jest.fn(async () => ({
        ok: true,
        blob: async () => new Blob(['fake']),
      })) as unknown as typeof fetch;

      class FakeFileReader {
        result: string | null = null;
        onloadend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsDataURL(): void {
          this.result = 'data:image/webp;base64,AAAA';
          this.onloadend?.();
        }
      }
      (global as unknown as { FileReader: unknown }).FileReader = FakeFileReader;

      const cache = new Map<string, string>();
      await warmDomAssetCache(fakeRoot, cache);
      // Both canonical currentSrc AND relative src attribute must resolve to data URL
      expect(cache.get('https://nshapes.app/assets/foe.webp')).toBe('data:image/webp;base64,AAAA');
      expect(cache.get('/assets/foe.webp')).toBe('data:image/webp;base64,AAAA');

      // Cloned node with relative src gets inlined instead of stripped
      let clonedSrc: string | null = '/assets/foe.webp';
      const cloneImg = {
        getAttribute: (k: string) => (k === 'src' ? clonedSrc : null),
        setAttribute: (k: string, v: string) => {
          if (k === 'src') clonedSrc = v;
        },
        removeAttribute: (k: string) => {
          if (k === 'src') clonedSrc = null;
        },
      };
      const cloneNode = {
        style: {} as Record<string, string>,
        querySelectorAll: (sel: string) => (sel === 'img' ? [cloneImg] : []),
      };
      const liveEl = {
        getBoundingClientRect: () => ({ width: 360, height: 640 }),
        cloneNode: () => cloneNode,
        querySelectorAll: () => [],
      } as unknown as HTMLElement;

      (global as unknown as { XMLSerializer: unknown }).XMLSerializer = class {
        serializeToString() {
          return `<img src="${clonedSrc ?? ''}" />`;
        }
      };

      const { svgMarkup } = serializeElementToSvgMarkup(liveEl, '', cache);
      expect(svgMarkup).toContain('data:image/webp;base64,AAAA');

      // startDomVideoRecording: when recorder.start() throws, tracks stop & null is returned
      const trackStop = jest.fn();
      const fakeTrack = { stop: trackStop };
      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ clearRect: jest.fn(), fillRect: jest.fn(), drawImage: jest.fn(), fillStyle: '' }),
        captureStream: () => ({ getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] }),
      };
      (global as unknown as { window: unknown }).window = {};
      (global as unknown as { document: unknown }).document = {
        createElement: () => fakeCanvas,
        styleSheets: [],
      };
      (global as unknown as { MediaStream: unknown }).MediaStream = class {
        constructor(public tracks: unknown[]) {}
      };
      (global as unknown as { MediaRecorder: unknown }).MediaRecorder = class {
        static isTypeSupported = () => true;
        state = 'inactive';
        start() {
          throw new Error('codec unsupported');
        }
      };

      const failedHandle = startLiveElementVideoRecording({ element: liveEl, fileBaseName: 'test' });
      expect(failedHandle).toBeNull();
      expect(trackStop).toHaveBeenCalledTimes(1);

      // startLiveElementVideoRecording: when recorder.stop() throws, stopAndExport resolves instead of hanging forever
      (global as unknown as { MediaRecorder: unknown }).MediaRecorder = class {
        static isTypeSupported = () => true;
        state = 'recording';
        onstop: (() => void) | null = null;
        onerror: (() => void) | null = null;
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        start() {
          this.state = 'recording';
        }
        stop() {
          throw new Error('recorder exploded');
        }
      };
      const handle = startLiveElementVideoRecording({ element: liveEl, fileBaseName: 'test' });
      expect(handle).not.toBeNull();
      const exported = await handle!.stopAndExport();
      expect(exported.ok).toBe(false);
      expect(exported.channel).toBe('failed');
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
      (global as unknown as { FileReader: unknown }).FileReader = origFileReader;
      (global as unknown as { document?: unknown }).document = origDocument;
      (global as unknown as { window?: unknown }).window = origWindow;
      (global as unknown as { MediaRecorder?: unknown }).MediaRecorder = origMediaRecorder;
      (Platform as unknown as { OS: string }).OS = origPlatformOs;
    }
  });

  it('BUG-NET-12: SpectatorReplayModal does not crash when switching from a longer replay to a shorter replay or receiving malformed replay actions', () => {
    jest.useFakeTimers();
    __setAppActiveForTests(true);
    try {
      const longReplay = makeSocialReplay({
        replayId: 'LONG01',
        build: { ...makeSocialReplay().build, levelId: '1-2' },
        replayBundle: {
          recordingJson: JSON.stringify({
            v: 1,
            seed: 42,
            actions: [
              { type: 'TICK', ms: 100, n: 5 },
              { type: 'TICK', ms: 100, n: 5 },
              { type: 'TICK', ms: 100, n: 5 },
              { type: 'TICK', ms: 100, n: 5 },
            ],
          }),
        },
      });
      const shortReplay = makeSocialReplay({
        replayId: 'SHORT1',
        build: { ...makeSocialReplay().build, levelId: '1-2' },
        replayBundle: {
          recordingJson: JSON.stringify({
            v: 1,
            seed: 42,
            actions: [],
          }),
        },
      });
      const corruptReplay = makeSocialReplay({
        replayId: 'BAD001',
        build: { ...makeSocialReplay().build, levelId: '1-2' },
        replayBundle: {
          recordingJson: JSON.stringify({
            v: 1,
            seed: 42,
            actions: [null, { type: 'TICK', ms: 100, n: Number.POSITIVE_INFINITY }],
          }),
        },
      });

      const view = render(
        React.createElement(SpectatorReplayModal, {
          visible: true,
          replay: longReplay,
          onClose: jest.fn(),
        }),
      );

      // Advance playback past frame 0 -> frameIdx becomes >= 2
      act(() => {
        jest.advanceTimersByTime(1600);
      });

      // Switch directly to a 1-frame replay (frames.length === 1 < frameIdx): MUST NOT crash on currentFrame!.atMs!
      expect(() => {
        view.rerender(
          React.createElement(SpectatorReplayModal, {
            visible: true,
            replay: shortReplay,
            onClose: jest.fn(),
          }),
        );
      }).not.toThrow();

      // Malformed/corrupt replay actions must also render safely without throwing or hanging
      expect(() => {
        view.rerender(
          React.createElement(SpectatorReplayModal, {
            visible: true,
            replay: corruptReplay,
            onClose: jest.fn(),
          }),
        );
      }).not.toThrow();

      view.unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('BUG-NET-13: LeaderboardModal ignores stale out-of-order responses and passes summit evolutionUnlockContext for summit: scopes', async () => {
    const resolvers: Record<string, (val: Response) => void> = {};
    const fetchMock = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/social/profile')) {
        return Promise.resolve({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              created: true,
              profile: {
                playerId: 'p-me',
                displayName: 'Me',
                fighter: 'Orange Tabby',
                friendCode: 'ME1234',
                createdAt: 1,
                updatedAt: 1,
                token: 'tok-me',
              },
            }),
        } as Response);
      }
      if (url.includes('/social/friends')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ friends: [] }),
        } as Response);
      }
      if (url.includes('/social/leaderboard')) {
        const key = url.includes('summit%3Astandard') ? 'summit' : 'adventure';
        return new Promise<Response>(resolve => {
          resolvers[key] = resolve;
        });
      }
      return Promise.resolve({ ok: true, status: 200, text: async () => '{}' } as Response);
    });

    const origFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;

    try {
      const { getByTestId, getAllByText, findByText, queryByText, rerender } = render(
        React.createElement(LeaderboardModal, {
          visible: true,
          initialScope: 'adventure:1-1',
          initialView: 'global',
          onClose: jest.fn(),
        }),
      );

      await waitFor(() => expect(resolvers.adventure).toBeDefined());

      // Switch to Summit scope BEFORE adventure:1-1 response returns
      rerender(
        React.createElement(LeaderboardModal, {
          visible: true,
          initialScope: 'summit:standard',
          initialView: 'global',
          onClose: jest.fn(),
        }),
      );
      await waitFor(() => expect(resolvers.summit).toBeDefined());

      // Newer Summit response arrives FIRST
      await act(async () => {
        resolvers.summit({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              scope: 'summit:standard',
              metric: 'dpm',
              view: 'global',
              entries: [
                makeLeaderboardEntry({
                  displayName: 'SummitChamp',
                  scope: 'summit:standard',
                  mode: 'summit',
                }),
              ],
              selfEntry: null,
              friendCount: 0,
            }),
        } as Response);
      });
      await findByText('SummitChamp');

      // Stale Adventure response arrives SECOND — MUST NOT overwrite SummitChamp!
      await act(async () => {
        resolvers.adventure({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              scope: 'adventure:1-1',
              metric: 'dpm',
              view: 'global',
              entries: [makeLeaderboardEntry({ displayName: 'StaleMeadowUser' })],
              selfEntry: null,
              friendCount: 0,
            }),
        } as Response);
      });
      expect(queryByText('StaleMeadowUser')).toBeNull();
      expect(await findByText('SummitChamp')).toBeTruthy();

      // Tapping a weapon badge in Summit scope opens WeaponExplainer with evolutionUnlockContext="summit"
      const row = getByTestId('leaderboard-row-1');
      expect(row).toBeTruthy();
      fireEvent.press(getAllByText(/Blast Powder/i)[0]);
      await waitFor(() => expect(mockLastWeaponExplainerProps?.evolutionUnlockContext).toBe('summit'));
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });

  it('BUG-NET-14 & BUG-NET-15: LeaderboardModal clears stale entries on scope change and masks profane names across Social UI & Highlight Reel', async () => {
    // 1. RivalComparisonCard masks profane displayName on Watch button
    const rival = makeLeaderboardEntry({ displayName: 'fuckface' });
    const rivalView = render(
      React.createElement(RivalComparisonCard, {
        selfFighter: 'Orange Tabby',
        selfStats: rival.stats,
        selfTrace: [],
        rival: {
          entry: rival,
          relation: 'ahead',
          dpmDelta: -40,
          clearMsDelta: 2000,
          biggestHitDelta: -10,
        },
        onWatchRival: jest.fn(),
      }),
    );
    expect(rivalView.queryByText(/fuck/i)).toBeNull();
    expect(rivalView.getByText(/Watch Trail Critter/i)).toBeTruthy();

    // 2. Highlight Reel masks profane displayName
    const reel = buildHighlightReelFromSocialReplay(makeSocialReplay({ displayName: 'shithead' }));
    expect(reel.displayName).toBe('Trail Critter');

    // 3. LeaderboardModal clears stale entries when scope changes & sanitizes challenge accessibilityLabel
    const origFetch = global.fetch;
    let resolveScope2: ((res: Response) => void) | null = null;
    (global as unknown as { fetch: typeof fetch }).fetch = jest.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/social/profile')) {
        return Promise.resolve({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              created: true,
              profile: {
                playerId: 'p-me',
                displayName: 'Me',
                hasCustomName: true,
                fighter: 'Orange Tabby',
                friendCode: 'ME1234',
                createdAt: 1,
                updatedAt: 1,
                token: 'tok-me',
              },
            }),
        } as Response);
      }
      if (url.includes('/social/friends')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => JSON.stringify({ friends: [] }),
        } as Response);
      }
      if (url.includes('adventure%3A1-1')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              scope: 'adventure:1-1',
              metric: 'dpm',
              view: 'global',
              entries: [makeLeaderboardEntry({ displayName: 'fuckface', rank: 1 })],
              selfEntry: null,
              friendCount: 0,
            }),
        } as Response);
      }
      return new Promise<Response>(resolve => {
        resolveScope2 = resolve;
      });
    }) as unknown as typeof fetch;

    try {
      const { getByText, findByTestId, queryByTestId, rerender } = render(
        React.createElement(LeaderboardModal, {
          visible: true,
          initialScope: 'adventure:1-1',
          initialView: 'global',
          onChallengeEntry: jest.fn(),
          onClose: jest.fn(),
        }),
      );
      const challengeBtn = await findByTestId('leaderboard-challenge-1');
      expect(challengeBtn.props.accessibilityLabel).toBe('Challenge Trail Critter');

      // Change scope -> stale row from 1-1 must disappear immediately while 1-2 loads
      rerender(
        React.createElement(LeaderboardModal, {
          visible: true,
          initialScope: 'adventure:1-2',
          initialView: 'global',
          onChallengeEntry: jest.fn(),
          onClose: jest.fn(),
        }),
      );
      expect(queryByTestId('leaderboard-row-1')).toBeNull();
      expect(getByText(/Loading scores/i)).toBeTruthy();
      expect(resolveScope2).not.toBeNull();
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });

  it('BUG-NET-16: applyCopiedBuild preserves equipped charms & skills when 0 target items can be equipped and deduplicates counts', () => {
    const tabbyRoot = SKILL_NODES.find(n => n.fighter === 'Orange Tabby' && n.roots.length > 0)!;
    const tabbySealed = SKILL_NODES.find(
      n => n.fighter === 'Orange Tabby' && (n.requires?.starsEarned ?? 0) > 0,
    )!;
    const save = {
      ...createNewSave(),
      armory: ['blast-powder'],
      charms: ['blast-powder'],
      unlockedFighters: ['Orange Tabby'] as CharacterName[],
      skillNodes: { 'Orange Tabby': [tabbyRoot.id] },
      stars: {}, // 0 stars -> cannot buy sealed skill
    };

    const res = applyCopiedBuild(save, {
      fighter: 'Orange Tabby',
      weapons: [{ id: 'chrono-shard', level: 2 }], // unowned!
      skillNodes: [tabbySealed.id, tabbySealed.id], // duplicate unbuyable skill
    });

    // Must NOT wipe existing weapon belt or existing fighter skill tree when 0 requested items applied
    expect(res.save.charms).toEqual(['blast-powder']);
    expect(res.save.skillNodes['Orange Tabby']).toEqual([tabbyRoot.id]);
    // Duplicate skill counted once: appliedCount + missing.length === totalRequested
    expect(res.appliedCount + res.missing.length).toBe(res.totalRequested);
  });

  it('BUG-NET-17: concurrent ensureSocialProfile calls share a single POST /social/profile request', async () => {
    let resolvePost!: (res: Response) => void;
    const fetchImpl = jest.fn(
      () =>
        new Promise<Response>(resolve => {
          resolvePost = resolve;
        }),
    ) as unknown as typeof fetch;

    const p1 = ensureSocialProfile('Orange Tabby', 'Alice', { fetchImpl, serverBaseUrl: 'https://worker.test' });
    const p2 = ensureSocialProfile('Sly Fox', 'Alice2', { fetchImpl, serverBaseUrl: 'https://worker.test' });

    expect(fetchImpl).toHaveBeenCalledTimes(1);

    resolvePost({
      ok: true,
      status: 201,
      text: async () =>
        JSON.stringify({
          created: true,
          profile: {
            playerId: 'p-shared',
            displayName: 'Alice',
            fighter: 'Orange Tabby',
            friendCode: 'ALC999',
            createdAt: 1,
            updatedAt: 1,
            token: 'tok-shared',
          },
        }),
    } as Response);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1?.playerId).toBe('p-shared');
    expect(r2?.playerId).toBe('p-shared');
  });

  it('BUG-NET-18: SharedReplayLandingModal clamps invalid stars, formatClearTime/sanitizePaceTrace handle NaN/Infinity, and loadFriends filters corrupt entries', () => {
    expect(formatClearTime(Number.NaN)).toBe('0:00.0');
    expect(formatClearTime(Number.POSITIVE_INFINITY)).toBe('0:00.0');
    const trace = sanitizePaceTrace([
      { tMs: Number.POSITIVE_INFINITY, foeHpPct: Number.NaN, dmg: Number.POSITIVE_INFINITY },
    ]);
    expect(trace).toEqual([{ tMs: 0, foeHpPct: 0, dmg: 0 }]);

    // Corrupted friend list in storage
    mockStorageMap.set(
      'nshapes_social_friends_v1',
      JSON.stringify([null, 42, { bad: true }, { playerId: 'f1', displayName: 'Buddy', fighter: 'Corgi', friendCode: 'BUD123', addedAt: 1 }]),
    );
    const friends = SocialProfileStorage.loadFriends();
    expect(friends).toHaveLength(1);
    expect(friends[0].playerId).toBe('f1');

    // Out-of-range negative stars does not throw RangeError
    expect(() =>
      render(
        React.createElement(SharedReplayLandingModal, {
          visible: true,
          replay: makeSocialReplay({
            stats: { ...makeSocialReplay().stats, stars: -2 },
          }),
          onWatch: jest.fn(),
          onChallenge: jest.fn(),
          onClose: jest.fn(),
        }),
      ),
    ).not.toThrow();
  });
});

describe('BUGFIX coop-net: Analytics engine, dashboard & PostHog client', () => {
  beforeEach(() => {
    mockStorageMap.clear();
    __resetAnalyticsForTests();
    __enableAnalyticsForTests();
  });

  it('BUG-NET-19: AnalyticsDashboard renders feedback tag percentage on 0..100% scale and includes tailwind drops in audit summary', () => {
    const view = render(
      React.createElement(AnalyticsDashboard, { initialSource: 'import' }),
    );
    const ver = CURRENT_BALANCE_ERA.minVersion;
    const payload = JSON.stringify([
      {
        event: 'fight_ended',
        distinct_id: 'u1',
        properties: {
          fight_id: 'f-tag-1',
          app_version: ver,
          env: 'prod',
          mode: 'adventure',
          level_id: '2-1',
          outcome: 'won',
          sets: 6,
          duration_ms: 30_000,
          fun_rating: 'up',
          fun_tags: ['close_call'],
        },
      },
      {
        event: 'fight_ended',
        distinct_id: 'u2',
        properties: {
          fight_id: 'f-tw-1',
          app_version: ver,
          env: 'prod',
          mode: 'adventure',
          level_id: '2-1',
          outcome: 'won',
          sets: 6,
          duration_ms: 30_000,
          tailwindActive: true,
        },
      },
    ]);

    fireEvent.changeText(view.getByTestId('analytics-import-input'), payload);
    fireEvent.press(view.getByTestId('analytics-import-apply'));
    fireEvent.press(view.getByTestId('analytics-hygiene-toggle'));
    expect(view.getByText(/1 tailwind/i)).toBeTruthy();

    fireEvent.press(view.getByTestId('analytics-tab-enjoyment'));
    // 1 of 1 rated fight has 'close_call' -> 100.0% (NOT 1.0%!)
    expect(view.getByText('1 (100.0%)')).toBeTruthy();
  });

  it('BUG-NET-20: dashboardEngine parses string "false" booleans properly, orders fight_rated by timestamp, clears tags on empty [], strips whitespace+v versions, and guards NaN timestamps', () => {
    const normalized = normalizePostHogLikeEvent({
      event: 'fight_ended',
      distinct_id: 'd1',
      timestamp: '2026-12-01T10:00:00.000Z',
      properties: {
        fight_id: 'f-bool-1',
        app_version: '  v0.1.280 ',
        mode: 'adventure',
        level_id: '2-2',
        outcome: 'lost',
        close_call: 'false',
        died_with_hints: '0',
      },
    })!;
    expect(normalized.closeCall).toBe(false);
    expect(normalized.diedWithHints).toBe(false);
    expect(normalized.appVersion).toBe('0.1.280');

    // DESC-ordered fight_rated events: newer rating (up, fun_tags: []) appears FIRST, older (down, ['bug_in_game']) SECOND
    const imported = parseAnalyticsImportJson(
      JSON.stringify([
        {
          event: 'fight_ended',
          distinct_id: 'd1',
          timestamp: '2026-12-01T10:00:00.000Z',
          properties: {
            fight_id: 'f-rate-order',
            mode: 'adventure',
            level_id: '2-2',
            outcome: 'won',
            fun_rating: 'down',
            fun_tags: ['bug_in_game'],
          },
        },
        {
          event: 'fight_rated',
          distinct_id: 'd1',
          timestamp: '2026-12-01T10:10:00.000Z',
          properties: { fight_id: 'f-rate-order', fun_rating: 'up', fun_tags: [] },
        },
        {
          event: 'fight_rated',
          distinct_id: 'd1',
          timestamp: '2026-12-01T10:05:00.000Z',
          properties: { fight_id: 'f-rate-order', fun_rating: 'down', fun_tags: ['bug_in_game'] },
        },
      ]),
    );
    expect(imported.rows[0].funRating).toBe('up');
    expect(imported.rows[0].funTags).toEqual([]);

    // Non-finite timestamp in BattleRecord does not throw RangeError
    expect(() =>
      normalizeBattleRecord({
        at: Number.NaN,
        levelId: '1-1',
        levelName: 'Meadow',
        fighter: 'Orange Tabby',
        foe: 'Fox',
        outcome: 'won',
        stars: 3,
        durationMs: 1000,
        damage: 100,
        dpm: 600,
        sets: 3,
        mistakes: 0,
        biggestHit: 40,
        weapons: [],
      } as unknown as Parameters<typeof normalizeBattleRecord>[0]),
    ).not.toThrow();
  });

  it('BUG-NET-21: posthog omits initial_mode until known, retries HTTP 429/408, drains mid-flush events, and guards corrupted session JSON', async () => {
    const fetchMock = jest.fn();
    const origFetch = global.fetch;
    (global as unknown as { fetch: typeof fetch }).fetch = fetchMock as unknown as typeof fetch;

    try {
      // 1. Corrupted partial session JSON does not produce NaN
      mockStorageMap.set('analytics_session_v1', JSON.stringify({ sessionId: 's1', lastActivityAtMs: Date.now() }));
      const sess = touchSession(Date.now(), { incrementFight: true });
      expect(Number.isFinite(sess.sessionNumber)).toBe(true);
      expect(Number.isFinite(sess.fightIndex)).toBe(true);

      // 2. app_opened must NOT freeze $set_once.initial_mode = 'unknown'
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      capture('app_opened');
      await flush();
      const firstBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(firstBody.batch[0].properties.$set_once.initial_mode).toBeUndefined();

      // First actual fight sets $set_once.initial_mode = 'adventure'
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      stageEvent(
        'fight_ended',
        { mode: 'adventure', level_id: '1-2', outcome: 'won', duration_ms: 20_000 },
        { profileDelta: { mode: 'adventure', outcome: 'won', durationMs: 20_000 } },
      );
      commitStagedEvent('done', false);
      await flush();
      const fightBody = JSON.parse(fetchMock.mock.calls[1][1].body);
      expect(fightBody.batch[0].properties.$set_once.initial_mode).toBe('adventure');

      // 3. HTTP 429 and 408 keep events queued for retry instead of dropping them
      fetchMock.mockResolvedValueOnce({ ok: false, status: 429 });
      capture('retry_429');
      await flush();
      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toHaveLength(1);

      fetchMock.mockResolvedValueOnce({ ok: false, status: 408 });
      await flush();
      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toHaveLength(1);

      // 4. Events queued while a flush POST is in flight drain automatically when POST 1 completes
      let resolveFirstPost!: (res: { ok: boolean; status: number }) => void;
      fetchMock.mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirstPost = resolve;
          }),
      );
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });

      const flushPromise = flush();
      capture('queued_mid_flush');
      resolveFirstPost({ ok: true, status: 200 });
      await flushPromise;

      expect(JSON.parse(mockStorageMap.get('analytics_queue') ?? '[]')).toEqual([]);
      // Both the original 429 event and queued_mid_flush were delivered!
      const lastBatch = JSON.parse(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][1].body).batch;
      expect(lastBatch.some((e: { event: string }) => e.event === 'queued_mid_flush')).toBe(true);
    } finally {
      (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });

  it('BUG-NET-22: posthogRules and posthogBreakdown clear stale bug_in_game tags on explicit empty fight_rated and handle DESC order + null events', () => {
    const minVer = getMinValidVersion('all', undefined, 'adventure');
    const rawEvents: unknown[] = [
      null,
      'invalid',
      {
        event: 'fight_ended',
        distinct_id: 'p1',
        timestamp: '2026-12-03T10:00:00.000Z',
        properties: {
          fight_id: 'f-clear-bug',
          app_version: ` v${minVer} `,
          env: 'prod',
          mode: 'adventure',
          level_id: '2-3',
          outcome: 'won',
          sets: 6,
          duration_ms: 30_000,
          damage: 300,
          dpm: 600,
          weapons: ['blast-powder'],
          fun_rating: 'down',
          fun_tags: ['bug_in_game'],
        },
      },
      // Newer rating clears bug_in_game via explicit fun_tags: []
      {
        event: 'fight_rated',
        distinct_id: 'p1',
        timestamp: '2026-12-03T10:10:00.000Z',
        properties: { fight_id: 'f-clear-bug', fun_rating: 'up', fun_tags: [] },
      },
      // Older DESC rating should NOT overwrite newer rating
      {
        event: 'fight_rated',
        distinct_id: 'p1',
        timestamp: '2026-12-03T10:02:00.000Z',
        properties: { fight_id: 'f-clear-bug', fun_rating: 'down', fun_tags: ['bug_in_game'] },
      },
    ];

    const rulesRes = filterFightEvents(rawEvents as Record<string, unknown>[], {
      mode: 'adventure',
      eraId: 'current',
    });
    expect(rulesRes.fights).toHaveLength(1);
    expect(rulesRes.fights[0].funRating).toBe('up');
    expect(rulesRes.fights[0].funTags).toEqual([]);
    expect(rulesRes.fights[0].appVersion).toBe(minVer);

    const breakdown = buildPostHogBalanceBreakdown(rawEvents as Record<string, unknown>[], {
      eraScope: 'all',
      replayFights: false,
    });
    expect(breakdown.inventory.excludedBugOrEmpty).toBe(0);
    expect(breakdown.fights).toHaveLength(1);
    expect(breakdown.fights[0].funRating).toBe('up');
    expect(breakdown.fights[0].funTags).toEqual([]);
  });
});

describe('BUGFIX coop-net: Feedback store, composer, context & deck', () => {
  beforeEach(() => {
    mockStorageMap.clear();
    __resetFeedbackStoreForTests();
  });

  it('BUG-NET-23: same-ms save + clear does not resurrect deleted entry, flushes are serialized, and array storage is ignored', async () => {
    // 1. Corrupt array JSON in storage is rejected cleanly
    mockStorageMap.set('nshapes_item_feedback_entries_v1', '[]');
    mockStorageMap.set('nshapes_item_feedback_pending_v1', '[]');
    expect(getFeedbackSnapshot().entriesByKey).toEqual({});
    expect(getFeedbackSnapshot().pendingCount).toBe(0);

    // 2. Same-millisecond saveItemFeedback + clearItemFeedback while POST is in flight
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    let resolvePost!: (res: Response) => void;
    const calls: { method: string; url: string }[] = [];
    const fetchImpl = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({ method, url });
      if (url.includes('/social/profile')) {
        return Promise.resolve({
          ok: true,
          status: 201,
          text: async () =>
            JSON.stringify({
              created: true,
              profile: {
                playerId: 'p-fb',
                displayName: 'FB',
                fighter: 'Orange Tabby',
                friendCode: 'FB1234',
                createdAt: 1,
                updatedAt: 1,
                token: 'tok-fb',
              },
            }),
        } as Response);
      }
      if (method === 'POST' && url.endsWith('/feedback')) {
        return new Promise<Response>(resolve => {
          resolvePost = resolve;
        });
      }
      if (method === 'DELETE') {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ removed: true }) } as Response);
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({}) } as Response);
    }) as unknown as typeof fetch;

    try {
      saveItemFeedback(
        { targetType: 'weapon', targetId: 'blast-powder', verdict: 'love', tags: [], note: 'Boom' },
        { fetchImpl, serverBaseUrl: 'https://worker.test' },
      );

      await waitFor(() => expect(resolvePost).toBeDefined());

      // Clear in the EXACT same millisecond while POST is still in flight!
      clearItemFeedback('weapon', 'blast-powder', { fetchImpl, serverBaseUrl: 'https://worker.test' });
      expect(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']).toBeUndefined();

      // Now POST finishes -> MUST NOT resurrect entry AND serialized flush must run DELETE next!
      resolvePost({
        ok: true,
        status: 201,
        json: async () => ({
          created: true,
          entry: {
            id: 'srv-1',
            targetType: 'weapon',
            targetId: 'blast-powder',
            targetName: 'Blast Powder',
            playerId: 'p-fb',
            playerCode: 'FB1234',
            authorName: 'FB',
            verdict: 'love',
            tags: [],
            note: 'Boom',
            copySnapshot: '',
            appVersion: '0.1.287',
            balanceEra: 'E42',
            status: 'open',
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
          },
        }),
      } as Response);

      await flushPendingFeedback({ fetchImpl, serverBaseUrl: 'https://worker.test' });
      expect(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']).toBeUndefined();
      expect(getFeedbackSnapshot().pendingCount).toBe(0);
      expect(calls.filter(c => c.method === 'POST' && c.url.endsWith('/feedback'))).toHaveLength(1);
      expect(calls.filter(c => c.method === 'DELETE')).toHaveLength(1);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('BUG-NET-24: FeedbackComposer keeps "Saved ✓" visible after Save and preserves dirty user drafts across background sync updates', () => {
    const Harness: React.FC = () => {
      const [existing, setExisting] = React.useState(getFeedbackSnapshot().entriesByKey['weapon:blast-powder']);
      return React.createElement(
        View,
        null,
        React.createElement(FeedbackComposer, {
          targetType: 'weapon',
          targetId: 'blast-powder',
          existing,
          onSaved: saved => setExisting(saved),
        }),
        React.createElement(
          TouchableOpacity,
          {
            testID: 'simulate-bg-sync',
            onPress: () =>
              setExisting({
                id: 'srv-sync',
                targetType: 'weapon',
                targetId: 'blast-powder',
                targetName: 'Blast Powder',
                playerId: 'p1',
                playerCode: 'NSH-1',
                authorName: 'Tester',
                verdict: 'ok',
                tags: ['hard_to_read'],
                note: 'Old server note',
                copySnapshot: '',
                appVersion: '0.1.287',
                balanceEra: 'E42',
                status: 'open',
                createdAt: 100,
                updatedAt: 999_999,
              }),
          },
          React.createElement(Text, null, 'Sync'),
        ),
      );
    };

    const view = render(React.createElement(Harness));
    fireEvent.press(view.getByTestId('feedback-verdict-love'));
    fireEvent.changeText(view.getByTestId('feedback-note-input'), 'Feels snappy!');
    fireEvent.press(view.getByTestId('feedback-save-btn'));

    // "Saved ✓" must remain visible after existing prop updates from save!
    expect(view.getByText('Saved ✓')).toBeTruthy();

    // Now user begins typing a new unsaved draft and a background server sync arrives -> draft preserved!
    fireEvent.changeText(view.getByTestId('feedback-note-input'), 'Work in progress draft...');
    fireEvent.press(view.getByTestId('simulate-bg-sync'));
    expect(view.getByTestId('feedback-note-input').props.value).toBe('Work in progress draft...');
  });

  it('BUG-NET-25: FeedbackContext ignores unknown targetIds (no fight soft-lock) and FeedbackDeckScreen reacts to prop changes', () => {
    const ContextProbe: React.FC = () => {
      const fb = useItemFeedback();
      return React.createElement(
        View,
        null,
        React.createElement(Text, { testID: 'fb-open-state' }, String(fb.isFeedbackOpen)),
        React.createElement(
          TouchableOpacity,
          {
            testID: 'open-invalid-target',
            onPress: () => fb.openItemFeedback({ targetType: 'weapon', targetId: 'nonexistent-legacy-id' }),
          },
          React.createElement(Text, null, 'OpenInvalid'),
        ),
        React.createElement(
          TouchableOpacity,
          {
            testID: 'open-valid-target',
            onPress: () => fb.openItemFeedback({ targetType: 'weapon', targetId: 'blast-powder' }),
          },
          React.createElement(Text, null, 'OpenValid'),
        ),
      );
    };

    const ctxView = render(
      React.createElement(FeedbackProvider, null, React.createElement(ContextProbe)),
    );
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('false');

    // Unknown target must NOT lock isFeedbackOpen = true
    fireEvent.press(ctxView.getByTestId('open-invalid-target'));
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('false');

    // Valid target opens cleanly
    fireEvent.press(ctxView.getByTestId('open-valid-target'));
    expect(ctxView.getByTestId('fb-open-state').props.children).toBe('true');

    // FeedbackDeckScreen updates active tab when initialType changes while mounted
    const deckView = render(
      React.createElement(FeedbackDeckScreen, { initialType: 'weapon', onClose: jest.fn() }),
    );
    expect(deckView.getByTestId('feedback-tab-weapon').props.accessibilityState?.selected).toBe(true);
    deckView.rerender(
      React.createElement(FeedbackDeckScreen, { initialType: 'fighter', onClose: jest.fn() }),
    );
    expect(deckView.getByTestId('feedback-tab-fighter').props.accessibilityState?.selected).toBe(true);
  });

  it('BUG-NET-26 (RT-01): fetchSocialReplay rejects malformed HTTP 200 payloads and SharedReplayLandingModal safely handles missing build/stats', async () => {
    const partialFetch = jest.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ replayId: 'BROKEN1' }),
    })) as unknown as typeof fetch;

    const bad = await fetchSocialReplay('BROKEN1', {
      fetchImpl: partialFetch,
      serverBaseUrl: 'https://worker.test',
    });
    expect(bad.ok).toBe(false);

    // Even if passed a malformed replay directly, SharedReplayLandingModal does not crash
    expect(() =>
      render(
        React.createElement(SharedReplayLandingModal, {
          visible: true,
          replay: {
            replayId: 'BROKEN1',
            mode: 'adventure',
            displayName: 'Ghost',
            fighter: 'Orange Tabby',
          } as unknown as SocialReplayResponse,
          onWatch: jest.fn(),
          onChallenge: jest.fn(),
          onClose: jest.fn(),
        }),
      ),
    ).not.toThrow();
  });

  it('BUG-NET-27 (RT-02): corrupted null/non-object entries inside feedback MMKV JSON are stripped without crashing FeedbackDeckScreen', () => {
    __resetFeedbackStoreForTests();
    mockStorageMap.set(
      'nshapes_item_feedback_entries_v1',
      JSON.stringify({
        'weapon:blast-powder': null,
        'weapon:broken': { notValid: true },
        'weapon:flint-spark': {
          id: 'ok-1',
          targetType: 'weapon',
          targetId: 'flint-spark',
          targetName: 'Flint Spark',
          playerId: 'p1',
          playerCode: 'NSH-1',
          authorName: 'Mom',
          verdict: 'love',
          status: 'addressed',
          createdAt: 1,
          updatedAt: 2,
        },
      }),
    );
    mockStorageMap.set(
      'nshapes_item_feedback_pending_v1',
      JSON.stringify({ bad: null, nope: { kind: 'bogus' } }),
    );

    const snap = getFeedbackSnapshot();
    expect(Object.keys(snap.entriesByKey)).toEqual(['weapon:flint-spark']);
    expect(snap.entriesByKey['weapon:flint-spark'].tags).toEqual([]);
    expect(snap.pendingCount).toBe(0);

    expect(() =>
      render(React.createElement(FeedbackDeckScreen, { initialType: 'weapon', onClose: jest.fn() })),
    ).not.toThrow();
  });

  it('BUG-NET-28 (RT-03): AnalyticsDashboard header subtitle renders cleanly with shrinkable container styles for narrow viewports', () => {
    const view = render(React.createElement(AnalyticsDashboard, { initialSource: 'simulated' }));
    const subtitle = view.getByText(/Stage:/i);
    expect(subtitle).toBeTruthy();
    expect(subtitle.props.style).toMatchObject({ flexShrink: 1 });
  });
});
