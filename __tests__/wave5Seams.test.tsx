/**
 * Wave 5 cross-lane seams ([UI-16] + [UI-21] + [UI-23]):
 * 1. SettingsSheet Text Size ↔ the single global `TextSizeStorage` (no duplicate store):
 *    toggling in Settings re-renders every `useTextScale()` consumer instantly.
 * 2. AdventureRun Pause → 1-tap `<PauseAudioPills>` (Music / SFX / Haptics / All Settings) and
 *    Camp's ≥44px "Settings" launcher (replacing the mislabeled "Sound: on/off" toggle) opening the
 *    global SettingsSheet while mirroring `save.musicOn` / `save.effectsOn`.
 * 3. AdventureRun `useKeyboardNav`: card-slot hotkeys, H hint, S sacrifice, Backspace clear,
 *    Escape pause/resume, and z-priority so board keys never fire beneath Pause, inspectors or Settings.
 */
import React from 'react';
import { Platform,Text } from 'react-native';
import { act,cleanup,fireEvent,render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FightEffectsStorage,SettingsSheet } from '@/components/SettingsSheet';
import { __resetKeyboardNavForTests } from '@/hooks/useKeyboardNav';
import { KeybindingsStorage } from '@/utils/keybindings';
import { HapticsStorage } from '@/utils/hapticsStorage';
import { MusicStorage,SoundStorage,storage } from '@/utils/storage';
import { TextSizeStorage,useTextScale } from '@/utils/textSizeStorage';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('@/audio', () => {
  const band = new Proxy(
    { inFight: false, current: 'title', gridMs: 62.5 },
    {
      get(target, key: string) {
        if (key in target) return (target as Record<string, unknown>)[key];
        return () => undefined;
      },
    }
  );
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID }: { testID?: string }) => ReactActual.createElement(View, { testID }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID }: { testID?: string }) => ReactActual.createElement(View, { testID }),
  };
});

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
const wrap = (ui: React.ReactElement) => <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>;
const noop = () => {};
type ReactTestInstance = ReturnType<ReturnType<typeof render>['getByTestId']>;

/** Fake web `window` keydown bus (the hook is a no-op off web). */
const withWebPlatform = (fn: (dispatchKey: (key: string) => void) => void) => {
  const origOs = Platform.OS;
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const hadWindow = 'window' in g && g.window !== undefined;
  const win = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
  const origAdd = win.addEventListener;
  const origRemove = win.removeEventListener;
  const origMatchMedia = win.matchMedia;
  win.matchMedia = () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
  const listeners = new Set<(e: unknown) => void>();
  win.addEventListener = (type: string, cb: (e: unknown) => void) => {
    if (type === 'keydown') listeners.add(cb);
  };
  win.removeEventListener = (type: string, cb: (e: unknown) => void) => {
    if (type === 'keydown') listeners.delete(cb);
  };
  const dispatchKey = (key: string) => {
    act(() => {
      const event = { key, metaKey: false, ctrlKey: false, altKey: false, target: null, preventDefault: noop };
      [...listeners].forEach(cb => cb(event));
    });
  };
  (Platform as { OS: string }).OS = 'web';
  try {
    fn(dispatchKey);
  } finally {
    cleanup();
    __resetKeyboardNavForTests();
    (Platform as { OS: string }).OS = origOs;
    if (hadWindow) {
      win.addEventListener = origAdd;
      win.removeEventListener = origRemove;
      win.matchMedia = origMatchMedia;
    } else {
      delete g.window;
    }
  }
};

/** Board card pressables, in slot order (their a11y label starts "<n> <color> <shading> <shape>"). */
const CARD_LABEL = /^(\d+) (orange|blue|pink|red|green|purple) (solid|striped|open) /;
const selectedFlags = (view: ReturnType<typeof render>) =>
  view.getAllByLabelText(CARD_LABEL).map(c => Boolean(c.props.accessibilityState?.selected));

beforeEach(() => {
  storage.clearAll();
  KeybindingsStorage.reset();
  TextSizeStorage.set('normal');
  FightEffectsStorage.set(true);
  HapticsStorage.set(true);
  MusicStorage.set(true);
  SoundStorage.set(true);
  __resetKeyboardNavForTests();
});

afterEach(() => {
  cleanup();
  __resetKeyboardNavForTests();
});

describe('Seam 1 — SettingsSheet Text Size drives the single global TextSizeStorage', () => {
  const ScaleProbe = () => <Text testID="scale-probe">{String(useTextScale())}</Text>;

  it('toggling Large in Settings instantly re-scales every useTextScale() consumer', () => {
    const view = render(
      wrap(
        <>
          <ScaleProbe />
          <SettingsSheet visible onClose={noop} />
        </>
      )
    );
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1');

    fireEvent.press(view.getByTestId('options-text-size-large'));
    expect(TextSizeStorage.get()).toBe('large');
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1.15');
    expect(view.getByTestId('options-text-size-large').props.accessibilityState?.selected).toBe(true);

    // External writes (any screen) flow back into the open sheet: one store, zero drift
    act(() => TextSizeStorage.set('normal'));
    expect(view.getByTestId('scale-probe')).toHaveTextContent('1');
    expect(view.getByTestId('options-text-size-normal').props.accessibilityState?.selected).toBe(true);
  });
});
