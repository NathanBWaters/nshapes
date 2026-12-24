/**
 * Unit + component verification for TrioEvo' Dopamine Max mode preference:
 * - Default-ON persistence via `DopamineMaxStorage` (`dopamine_max_enabled`)
 * - Reactive subscriber notifications & `useDopamineMaxEnabled()` hook
 * - First-class SettingsSheet Visual Comfort toggle row (`settings-dopamine-max-toggle`)
 */
import React from 'react';
import { act,cleanup,fireEvent,render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsSheet } from '@/components/SettingsSheet';
import { DOPAMINE_MAX_STORAGE_KEY,DopamineMaxStorage,FightEffectsStorage,ScreenFlashStorage,ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('@/audio', () => {
  const band = new Proxy(
    {
      inFight: false,
      current: 'title',
      playScreenMusic: () => undefined,
      stop: () => undefined,
    },
    {
      get(target, key: string) {
        if (key in target) return (target as Record<string, unknown>)[key];
        return () => undefined;
      },
    }
  );
  return {
    sfx: () => undefined,
    music: band,
    band,
    setMusicEnabled: () => undefined,
    setSfxOverride: () => undefined,
    unlockAudio: () => undefined,
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 375, height: 667 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

describe('Dopamine Max mode — persistence, reactive hook & SettingsSheet toggle', () => {
  beforeEach(() => {
    storage.clearAll();
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('defaults DopamineMaxStorage to true on fresh storage and persists toggles', () => {
    expect(DOPAMINE_MAX_STORAGE_KEY).toBe('dopamine_max_enabled');
    expect(DopamineMaxStorage.hasValue()).toBe(false);
    expect(DopamineMaxStorage.get()).toBe(true);

    const listener = jest.fn();
    const unsub = DopamineMaxStorage.subscribe(listener);

    DopamineMaxStorage.set(false);
    expect(DopamineMaxStorage.hasValue()).toBe(true);
    expect(DopamineMaxStorage.get()).toBe(false);
    expect(storage.getBoolean(DOPAMINE_MAX_STORAGE_KEY)).toBe(false);
    expect(listener).toHaveBeenLastCalledWith(false);

    DopamineMaxStorage.set(true);
    expect(DopamineMaxStorage.get()).toBe(true);
    expect(storage.getBoolean(DOPAMINE_MAX_STORAGE_KEY)).toBe(true);
    expect(listener).toHaveBeenLastCalledWith(true);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    DopamineMaxStorage.set(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('renders the Dopamine Max row enabled by default in SettingsSheet and toggles cleanly', () => {
    FightEffectsStorage.set(true);
    ScreenShakeStorage.set(true);
    ScreenFlashStorage.set(true);

    const view = render(wrap(<SettingsSheet visible onClose={() => {}} />));

    expect(view.getByText('Dopamine Max')).toBeTruthy();
    expect(
      view.getByText('Vivid weapon destruction & particle bursts right after each match')
    ).toBeTruthy();

    const toggle = view.getByTestId('settings-dopamine-max-toggle');
    expect(toggle.props.accessibilityState?.checked).toBe(true);
    expect(toggle).toHaveTextContent('ON');

    // Toggle OFF
    fireEvent.press(toggle);
    expect(DopamineMaxStorage.get()).toBe(false);
    expect(view.getByTestId('settings-dopamine-max-toggle').props.accessibilityState?.checked).toBe(
      false
    );
    expect(view.getByTestId('settings-dopamine-max-toggle')).toHaveTextContent('OFF');

    // Sibling visual comfort prefs remain untouched
    expect(FightEffectsStorage.get()).toBe(true);
    expect(ScreenShakeStorage.get()).toBe(true);
    expect(ScreenFlashStorage.get()).toBe(true);

    // Toggle ON
    fireEvent.press(view.getByTestId('settings-dopamine-max-toggle'));
    expect(DopamineMaxStorage.get()).toBe(true);
    expect(view.getByTestId('settings-dopamine-max-toggle').props.accessibilityState?.checked).toBe(
      true
    );
    expect(view.getByTestId('settings-dopamine-max-toggle')).toHaveTextContent('ON');

    // External storage mutation syncs the open sheet reactively
    act(() => {
      DopamineMaxStorage.set(false);
    });
    expect(view.getByTestId('settings-dopamine-max-toggle').props.accessibilityState?.checked).toBe(
      false
    );
    expect(view.getByTestId('settings-dopamine-max-toggle')).toHaveTextContent('OFF');
  });
});
