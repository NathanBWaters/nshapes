import React from 'react';
import { Linking,Platform } from 'react-native';
import { render,fireEvent,waitFor } from '@testing-library/react-native';
import { SettingsSheet } from '@/components/SettingsSheet';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { Chip } from '@/audio/chip';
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

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());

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

  describe('StyleStoreModal pure 2D skeletal rig rendering', () => {
    it('never mounts a legacy 2D/3D render mode toggle on iOS, Android, or Web', () => {
      for (const os of ['ios', 'android', 'web'] as const) {
        withPlatform(os, () => {
          const view = render(
            wrapSafeArea(
              <StyleStoreModal visible initialCharacter="axolotl" onClose={() => {}} />,
            ),
          );
          expect(view.queryByTestId('style-store-render-mode-toggle')).toBeNull();
          expect(view.queryByTestId('style-store-mode-3d')).toBeNull();
          view.unmount();
        });
      }
    });
  });

  describe('Deep links, unmatched routes, Co-Op URLs & haptics', () => {

    it('normalizes ws:// and wss:// Co-Op server URLs cleanly (even under RN URL polyfill)', () => {
      const wss = normalizeCoopServerBase(
        'wss://trioevo-coop-room.trioevo-coop-room.workers.dev/',
      );
      expect(wss).toEqual({
        httpBaseUrl: 'https://trioevo-coop-room.trioevo-coop-room.workers.dev',
        wsBaseUrl: 'wss://trioevo-coop-room.trioevo-coop-room.workers.dev',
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
          // #17: native fallback uses 4096-sample 2x-oversampled soft-knee limiter curve
          expect(fakeShaper.oversample).toBe('2x');
          expect(fakeShaper.curve).toBeInstanceOf(Float32Array);
          expect((fakeShaper.curve as Float32Array).length).toBe(4096);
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
});
