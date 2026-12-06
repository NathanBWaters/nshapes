import React from 'react';
import { Linking, Platform } from 'react-native';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { SettingsSheet } from '@/components/SettingsSheet';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import {
  Style3DAxolotlPreview as NativeStyle3DAxolotlPreview,
  THREE_D_TRACKS as NATIVE_THREE_D_TRACKS,
} from '@/components/wardrobe/Style3DAxolotlPreview.native';
import { Chip } from '@/audio/chip';
import { parseShareUrlParams } from '@/adventure/dailySeed';
import { normalizeCoopServerBase } from '@/coop/config';
import {
  __setHapticsModuleForTests,
  selectionHaptic,
  triggerHaptic,
  type HapticsModuleLike,
} from '@/utils/haptics';
import {
  DEFAULT_PRIVACY_POLICY_URL,
  DEFAULT_SUPPORT_URL,
  getStoreConfig,
} from '@/utils/storeUrls';
import {
  isRetryNudgeSeen,
  markRetryNudgeSeen,
  resetRetryNudgeForTest,
} from '@/adventure/components/LevelResults';
import {
  BlockedSocialPlayersStorage,
  buildLeaderboardReportUrl,
  containsObjectionableLanguage,
  safeDisplayNameForViewer,
} from '@/social/moderation';
import { updateSocialProfile } from '@/social/client';
import LeaderboardModal from '@/social/components/LeaderboardModal';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { storage } from '@/utils/storage';
import NotFoundScreen from '../app/+not-found';

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  const insets = { top: 47, right: 0, bottom: 34, left: 0 };
  return {
    useSafeAreaInsets: () => insets,
    SafeAreaInsetsContext: ReactActual.createContext(insets),
    SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  };
});

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('expo-router', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return {
    Redirect: ({ href }: { href: string }) =>
      ReactActual.createElement(Text, { testID: 'not-found-redirect' }, href),
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(() => Promise.resolve(true)),
  getStringAsync: jest.fn(() => Promise.resolve('')),
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: { name: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `icon-${props.name}` }),
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `fighter-${character}` }),
  };
});

jest.mock('@/social/client', () => {
  const actual = jest.requireActual('@/social/client');
  return {
    ...actual,
    ensureSocialProfile: jest.fn(),
    fetchSocialLeaderboard: jest.fn(),
    fetchSocialFriends: jest.fn(),
    pairSocialFriend: jest.fn(),
    removeSocialFriend: jest.fn(),
  };
});

const wrapSafeArea = (ui: React.ReactElement) => ui;

function withPlatform<T>(os: 'ios' | 'android' | 'web', fn: () => T): T {
  const orig = Platform.OS;
  (Platform as { OS: string }).OS = os;
  try {
    return fn();
  } finally {
    (Platform as { OS: string }).OS = orig;
  }
}

describe('Native Runtime & Store Compliance', () => {
  beforeEach(() => {
    storage.clearAll();
    BlockedSocialPlayersStorage.clear();
    resetRetryNudgeForTest();
    __setHapticsModuleForTests(null);
    jest.clearAllMocks();
    __setAppActiveForTests(true);
  });

  describe('storeUrls config resolution', () => {
    it('reads privacyPolicyUrl, supportUrl, and versions from expoConfig.extra', () => {
      const cfg = getStoreConfig({
        version: '1.2.3',
        extra: {
          privacyPolicyUrl: 'https://example.com/privacy.html',
          supportUrl: 'https://example.com/support.html',
          storeVersion: '1.2.3',
          buildVersion: '0.1.999',
        },
      });
      expect(cfg.privacyPolicyUrl).toBe('https://example.com/privacy.html');
      expect(cfg.supportUrl).toBe('https://example.com/support.html');
      expect(cfg.storeVersion).toBe('1.2.3');
      expect(cfg.buildVersion).toBe('0.1.999');
    });

    it('falls back safely to valid HTTPS defaults when expoConfig.extra is missing or invalid', () => {
      const cfg = getStoreConfig({
        extra: {
          privacyPolicyUrl: 'javascript:alert(1)',
          supportUrl: '/relative/support',
        },
      });
      expect(cfg.privacyPolicyUrl).toBe(DEFAULT_PRIVACY_POLICY_URL);
      expect(cfg.supportUrl).toBe(DEFAULT_SUPPORT_URL);
    });
  });

  describe('SettingsSheet native UX & link resilience', () => {
    it('hides web-only Keyboard Controls row on iOS and Android, and shows it on Web', () => {
      withPlatform('ios', () => {
        const view = render(wrapSafeArea(<SettingsSheet visible onClose={() => {}} />));
        expect(view.queryByTestId('options-keyboard-controls')).toBeNull();
        view.unmount();
      });

      withPlatform('android', () => {
        const view = render(wrapSafeArea(<SettingsSheet visible onClose={() => {}} />));
        expect(view.queryByTestId('options-keyboard-controls')).toBeNull();
        view.unmount();
      });

      withPlatform('web', () => {
        const view = render(wrapSafeArea(<SettingsSheet visible onClose={() => {}} />));
        expect(view.getByTestId('options-keyboard-controls')).toBeTruthy();
        view.unmount();
      });
    });

    it('handles Linking.openURL rejection gracefully by copying URL and showing notice', async () => {
      const openSpy = jest
        .spyOn(Linking, 'openURL')
        .mockRejectedValue(new Error('No browser installed'));

      try {
        const view = render(wrapSafeArea(<SettingsSheet visible onClose={() => {}} />));
        fireEvent.press(view.getByTestId('options-privacy-link'));

        await waitFor(() => {
          expect(view.getByTestId('options-link-notice')).toBeTruthy();
        });
      } finally {
        openSpy.mockRestore();
      }
    });
  });

  describe('StyleStoreModal native 3D hiding & native stub', () => {
    it('hides the 2D/3D render mode toggle on native iOS and Android', () => {
      withPlatform('ios', () => {
        const view = render(
          wrapSafeArea(
            <StyleStoreModal visible initialCharacter="axolotl" onClose={() => {}} />,
          ),
        );
        expect(view.queryByTestId('style-store-render-mode-toggle')).toBeNull();
        expect(view.queryByTestId('style-store-mode-3d')).toBeNull();
      });

      withPlatform('android', () => {
        const view = render(
          wrapSafeArea(
            <StyleStoreModal visible initialCharacter="axolotl" onClose={() => {}} />,
          ),
        );
        expect(view.queryByTestId('style-store-render-mode-toggle')).toBeNull();
      });
    });

    it('exports a clean zero-GLB native stub from Style3DAxolotlPreview.native', () => {
      expect(NATIVE_THREE_D_TRACKS[0]?.available).toBe(false);
      const rendered = render(
        <NativeStyle3DAxolotlPreview
          characterId="axolotl"
          clip="idle"
          track="track_a"
          active={false}
          yawDeg={0}
          pitchDeg={0}
          autoSpin={false}
          showSockets={false}
          size={180}
          onOrbitChange={() => {}}
        />,
      );
      expect(rendered.toJSON()).toBeNull();
    });
  });

  describe('Deep links, unmatched routes, Co-Op URLs & haptics', () => {
    it('safely parses valid deep links and ignores malformed percent-encoding without throwing', () => {
      expect(
        parseShareUrlParams('nshapes://?coop=FOX7&seed=4201&replay=REPLAY1'),
      ).toMatchObject({
        coop: 'FOX7',
        seedRaw: '4201',
        replay: 'REPLAY1',
      });

      expect(() =>
        parseShareUrlParams('nshapes://?seed=%E0%A4%A&coop=FOX7&level=%ZZ'),
      ).not.toThrow();

      const parsed = parseShareUrlParams('nshapes://?seed=%E0%A4%A&coop=FOX7');
      expect(parsed.coop).toBe('FOX7');
      expect(parsed.seedRaw).toBe('%E0%A4%A');
    });

    it('normalizes ws:// and wss:// Co-Op server URLs cleanly (even under RN URL polyfill)', () => {
      const wss = normalizeCoopServerBase(
        'wss://nshapes-coop-room.nshapes-coop-room.workers.dev/',
      );
      expect(wss).toEqual({
        httpBaseUrl: 'https://nshapes-coop-room.nshapes-coop-room.workers.dev',
        wsBaseUrl: 'wss://nshapes-coop-room.nshapes-coop-room.workers.dev',
      });

      const wsLocal = normalizeCoopServerBase('ws://localhost:8787');
      expect(wsLocal).toEqual({
        httpBaseUrl: 'http://localhost:8787',
        wsBaseUrl: 'ws://localhost:8787',
      });

      expect(normalizeCoopServerBase('wss://')).toBeNull();
      expect(normalizeCoopServerBase('ftp://example.com')).toBeNull();
    });

    it('redirects unmatched routes cleanly to / via app/+not-found.tsx', () => {
      const view = render(<NotFoundScreen />);
      expect(view.getByTestId('not-found-redirect').props.children).toBe('/');
    });

    it('swallows rejected expo-haptics promises cleanly on native devices without haptics', async () => {
      const failingHaptics: HapticsModuleLike = {
        ImpactFeedbackStyle: { Light: 'L', Medium: 'M', Heavy: 'H' },
        NotificationFeedbackType: { Success: 'S', Error: 'E', Warning: 'W' },
        impactAsync: jest.fn(() => Promise.reject(new Error('No haptic motor'))),
        notificationAsync: jest.fn(() => Promise.reject(new Error('No haptic motor'))),
        selectionAsync: jest.fn(() => Promise.reject(new Error('No haptic motor'))),
      };
      __setHapticsModuleForTests(failingHaptics);

      try {
        await withPlatform('ios', async () => {
          expect(() => selectionHaptic()).not.toThrow();
          await expect(triggerHaptic('success')).resolves.toBeUndefined();
        });
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(failingHaptics.selectionAsync).toHaveBeenCalledTimes(1);
        expect(failingHaptics.notificationAsync).toHaveBeenCalledTimes(1);
      } finally {
        __setHapticsModuleForTests(null);
      }
    });
  });

  describe('Native audio AudioParam & oversample guards', () => {
    it('never passes 0 to exponentialRampToValueAtTime and disables shaper oversample on native', () => {
      const expCalls: number[] = [];
      const makeParam = () => ({
        value: 0,
        setValueAtTime: jest.fn(),
        linearRampToValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn((val: number) => {
          expCalls.push(val);
          if (val <= 0) throw new RangeError('Value must be strictly positive');
        }),
        setTargetAtTime: jest.fn(),
        cancelScheduledValues: jest.fn(),
      });
      const makeNode = () => ({
        gain: makeParam(),
        frequency: makeParam(),
        Q: makeParam(),
        delayTime: makeParam(),
        detune: makeParam(),
        type: 'lowpass',
        curve: null as Float32Array | null,
        oversample: '4x',
        buffer: null,
        connect: jest.fn((dest: unknown) => dest),
        start: jest.fn(),
        stop: jest.fn(),
      });

      const fakeShaper = makeNode();
      const fakeCtx = {
        sampleRate: 44100,
        currentTime: 0,
        destination: { channelCount: 2 },
        createGain: jest.fn(() => makeNode()),
        createBiquadFilter: jest.fn(() => makeNode()),
        createWaveShaper: jest.fn(() => fakeShaper),
        createConvolver: jest.fn(() => makeNode()),
        createDelay: jest.fn(() => makeNode()),
        createPeriodicWave: jest.fn(() => ({})),
        createBufferSource: jest.fn(() => makeNode()),
        createBuffer: jest.fn((channels: number, len: number) => ({
          getChannelData: () => new Float32Array(len),
          numberOfChannels: channels,
        })),
      } as unknown as BaseAudioContext;

      withPlatform('ios', () => {
        const chip = new Chip();
        const restore = chip.useContext(fakeCtx);
        try {
          expect(fakeShaper.oversample).toBe('none');
          expect(() =>
            chip.noise({ at: 0, dur: 0.08, vol: 0, filter: 0, sweepTo: 0 }),
          ).not.toThrow();
          expect(expCalls.length).toBeGreaterThan(0);
          expect(expCalls.every(v => v > 0)).toBe(true);
        } finally {
          restore();
        }
      });
    });
  });

  describe('LevelResults retry nudge MMKV persistence', () => {
    it('persists retry-nudge seen state via MMKV without needing localStorage', () => {
      expect(isRetryNudgeSeen()).toBe(false);
      markRetryNudgeSeen();
      expect(isRetryNudgeSeen()).toBe(true);
      expect(storage.getString('nshapes:first_sub3_retry_nudge_seen')).toBe('1');
      resetRetryNudgeForTest();
      expect(isRetryNudgeSeen()).toBe(false);
    });
  });

  describe('Apple Guideline 1.2 UGC Moderation & Leaderboard Hide/Report', () => {
    it('blocks severe profanity & leetspeak without false-positiving on normal names', () => {
      expect(containsObjectionableLanguage('FuckYou')).toBe(true);
      expect(containsObjectionableLanguage('sh1tpost')).toBe(true);
      expect(containsObjectionableLanguage('b!tch')).toBe(true);
      expect(containsObjectionableLanguage('f.u.c.k')).toBe(true);
      expect(containsObjectionableLanguage('fuuuuck')).toBe(true);

      // Family-friendly & tricky non-offensive words must pass
      expect(containsObjectionableLanguage('Swift Tabby')).toBe(false);
      expect(containsObjectionableLanguage('Classic')).toBe(false);
      expect(containsObjectionableLanguage('Bandit Raccoon')).toBe(false);
      expect(containsObjectionableLanguage('Snap Viper')).toBe(false);
      expect(containsObjectionableLanguage('Bass')).toBe(false);
      expect(containsObjectionableLanguage('Scunthorpe')).toBe(false);
      expect(containsObjectionableLanguage('Assistant')).toBe(false);

      expect(safeDisplayNameForViewer('sh1thead')).toBe('Trail Critter');
      expect(safeDisplayNameForViewer('Cozy Otter')).toBe('Cozy Otter');
    });

    it('rejects objectionable display names in updateSocialProfile without sending network requests', async () => {
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        text: async () => '{}',
      } as Response);
      try {
        const res = await updateSocialProfile('SuperFuck99', 'Orange Tabby');
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error).toMatch(/family-friendly/i);
        }
        expect(fetchSpy).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('builds an HTTPS moderation report link anchored on supportUrl', () => {
      const url = buildLeaderboardReportUrl({
        playerId: 'p_bad123',
        displayName: 'BadName',
        scope: 'daily_today',
      });
      expect(url.startsWith(`${DEFAULT_SUPPORT_URL}?`)).toBe(true);
      expect(url).toContain('report=leaderboard_name');
      expect(url).toContain('playerId=p_bad123');
      expect(url).toContain('scope=daily_today');
    });

    it('persists block/unblock in MMKV and supports Hide, Report & Restore in LeaderboardModal', async () => {
      const client = require('@/social/client');
      client.ensureSocialProfile.mockResolvedValue({
        playerId: 'p_self',
        displayName: 'Brave Otter',
        fighter: 'Orange Tabby',
        friendCode: 'ABCD-1234',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
        token: 'tok_self',
      });
      client.fetchSocialLeaderboard.mockResolvedValue({
        ok: true,
        data: {
          scope: 'summit:daily:2026-06-01',
          metric: 'dpm',
          view: 'global',
          friendCount: 0,
          entries: [
            {
              rank: 1,
              replayId: 'rep_001',
              scope: 'summit:daily:2026-06-01',
              mode: 'summit',
              playerId: 'p_other_1',
              displayName: 'Speedy Badger',
              fighter: 'Orange Tabby',
              friendCode: 'BDG123',
              seed: 12345,
              isSelf: false,
              isFriend: false,
              stats: {
                dpm: 1420,
                clearMs: 42000,
                biggestHit: 480,
                totalDamage: 3200,
                matches: 14,
                mistakes: 0,
                stars: 3,
                victory: true,
                floorsCleared: 10,
              },
              build: {
                fighter: 'Orange Tabby',
                weapons: [],
              },
              paceTrace: [],
              submittedAt: 1700000000000,
            },
            {
              rank: 2,
              replayId: 'rep_002',
              scope: 'summit:daily:2026-06-01',
              mode: 'summit',
              playerId: 'p_other_2',
              displayName: 'f.u.c.k_troll',
              fighter: 'Axolotl',
              friendCode: 'TRL999',
              seed: 12345,
              isSelf: false,
              isFriend: false,
              stats: {
                dpm: 1200,
                clearMs: 49000,
                biggestHit: 390,
                totalDamage: 2800,
                matches: 12,
                mistakes: 1,
                stars: 2,
                victory: false,
                floorsCleared: 8,
              },
              build: {
                fighter: 'Axolotl',
                weapons: [],
              },
              paceTrace: [],
              submittedAt: 1700000000000,
            },
          ],
          selfEntry: null,
        },
      });
      client.fetchSocialFriends.mockResolvedValue({ ok: true, friends: [] });

      const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);

      try {
        const view = render(
          wrapSafeArea(
            <LeaderboardModal
              visible
              initialScope="summit:daily:2026-06-01"
              initialView="global"
              onClose={() => {}}
            />,
          ),
        );

        await waitFor(() => {
          expect(view.getByText('Speedy Badger')).toBeTruthy();
        });

        // Offensive remote display name is automatically redacted to Trail Critter
        expect(view.queryByText('f.u.c.k_troll')).toBeNull();
        expect(view.getByText('Trail Critter')).toBeTruthy();

        // Tap Report & Hide on rank 2
        fireEvent.press(view.getByTestId('leaderboard-moderate-2'));
        expect(view.getByTestId('leaderboard-moderation-modal')).toBeTruthy();
        fireEvent.press(view.getByTestId('moderation-report-btn'));

        await waitFor(() => {
          expect(BlockedSocialPlayersStorage.isBlocked('p_other_2')).toBe(true);
          expect(view.queryByText('Trail Critter')).toBeNull();
        });
        expect(openSpy).toHaveBeenCalledWith(expect.stringContaining('playerId=p_other_2'));

        // Open Friends drawer and restore the hidden player
        fireEvent.press(view.getByTestId('leaderboard-friends-btn'));
        await waitFor(() => {
          expect(view.getByTestId('blocked-players-section')).toBeTruthy();
          expect(view.getByTestId('unblock-player-p_other_2')).toBeTruthy();
        });

        fireEvent.press(view.getByTestId('unblock-player-p_other_2'));
        expect(BlockedSocialPlayersStorage.isBlocked('p_other_2')).toBe(false);
      } finally {
        openSpy.mockRestore();
      }
    });
  });
});
