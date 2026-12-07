/**
 * Unit + component verification for NShapes' Dopamine Max mode preference:
 * - Default-ON persistence via `DopamineMaxStorage` (`dopamine_max_enabled`)
 * - Reactive subscriber notifications & `useDopamineMaxEnabled()` hook
 * - First-class SettingsSheet Visual Comfort toggle row (`settings-dopamine-max-toggle`)
 */
import React from 'react';
import { Text } from 'react-native';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  DOPAMINE_MAX_STORAGE_KEY,
  DopamineMaxStorage,
  EDGE_BOUNCE_STORAGE_KEY,
  EdgeBounceStorage,
  FightEffectsStorage,
  ScreenFlashStorage,
  ScreenShakeStorage,
  useDopamineMaxEnabled,
  useEdgeBounceEnabled,
} from '@/utils/fxSettingsStorage';
import { scriptFor } from '@/adventure/fx/script';
import { storage } from '@/utils/storage';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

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

const HookProbe: React.FC = () => {
  const enabled = useDopamineMaxEnabled();
  const bounce = useEdgeBounceEnabled();
  return (
    <>
      <Text testID="dopamine-hook-value">{enabled ? 'ON' : 'OFF'}</Text>
      <Text testID="edge-bounce-hook-value">{bounce ? 'ON' : 'OFF'}</Text>
    </>
  );
};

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

  it('keeps useDopamineMaxEnabled reactively synced with DopamineMaxStorage mutations', () => {
    const view = render(<HookProbe />);
    expect(view.getByTestId('dopamine-hook-value')).toHaveTextContent('ON');

    act(() => {
      DopamineMaxStorage.set(false);
    });
    expect(view.getByTestId('dopamine-hook-value')).toHaveTextContent('OFF');

    act(() => {
      DopamineMaxStorage.set(true);
    });
    expect(view.getByTestId('dopamine-hook-value')).toHaveTextContent('ON');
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

  it('defaults EdgeBounceStorage to false, persists toggles, and syncs useEdgeBounceEnabled reactively', () => {
    expect(EDGE_BOUNCE_STORAGE_KEY).toBe('dopamine_edge_bounce_enabled');
    expect(EdgeBounceStorage.hasValue()).toBe(false);
    expect(EdgeBounceStorage.get()).toBe(false);

    const view = render(<HookProbe />);
    expect(view.getByTestId('edge-bounce-hook-value')).toHaveTextContent('OFF');

    const listener = jest.fn();
    const unsub = EdgeBounceStorage.subscribe(listener);

    act(() => {
      EdgeBounceStorage.set(true);
    });
    expect(EdgeBounceStorage.hasValue()).toBe(true);
    expect(EdgeBounceStorage.get()).toBe(true);
    expect(storage.getBoolean(EDGE_BOUNCE_STORAGE_KEY)).toBe(true);
    expect(listener).toHaveBeenLastCalledWith(true);
    expect(view.getByTestId('edge-bounce-hook-value')).toHaveTextContent('ON');

    act(() => {
      EdgeBounceStorage.set(false);
    });
    expect(EdgeBounceStorage.get()).toBe(false);
    expect(view.getByTestId('edge-bounce-hook-value')).toHaveTextContent('OFF');

    unsub();
  });

  it('stamps finishingBlow on player beats when scriptFor runs with isFinishingBlow: true', () => {
    const events = [
      { id: 1, type: 'hit' as const, amount: 42, slots: [0, 4, 8] },
      { id: 2, type: 'blast' as const, amount: 24, slots: [1, 3, 7], source: 'weapon:blast-powder' },
      { id: 3, type: 'foe_strike' as const, amount: 1 },
    ];

    const normal = scriptFor(events, { weapons: [], reduced: false, isFinishingBlow: false });
    const finisher = scriptFor(events, { weapons: [], reduced: false, isFinishingBlow: true });

    const normalBeats = normal.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    const finisherBeats = finisher.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));

    expect(normalBeats.every(b => !b.finishingBlow)).toBe(true);
    const playerFinisherBeats = finisherBeats.filter(b => b.event.type !== 'foe_strike');
    const foeFinisherBeats = finisherBeats.filter(b => b.event.type === 'foe_strike');
    expect(playerFinisherBeats.length).toBeGreaterThanOrEqual(2);
    expect(playerFinisherBeats.every(b => b.finishingBlow === true)).toBe(true);
    expect(foeFinisherBeats.every(b => !b.finishingBlow)).toBe(true);
  });
});
