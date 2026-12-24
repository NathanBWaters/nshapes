import React from 'react';
import { fireEvent,render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import RoundFunPrompt from '@/components/RoundFunPrompt';
import { __enableAnalyticsForTests,__resetAnalyticsForTests } from '@/analytics/posthog';

const mockMap = new Map<string, string>();
jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((k: string) => mockMap.get(k)),
    set: jest.fn((k: string, v: string) => mockMap.set(k, v)),
    remove: jest.fn((k: string) => mockMap.delete(k)),
  },
  SettingsStorage: { getSoundEnabled: jest.fn(() => true), setSoundEnabled: jest.fn() },
  SoundStorage: { get: jest.fn(() => true), set: jest.fn(), subscribe: jest.fn(() => () => {}) },
  MusicStorage: { get: jest.fn(() => true), set: jest.fn(), subscribe: jest.fn(() => () => {}) },
  ColorblindStorage: { get: jest.fn(() => false), set: jest.fn(), subscribe: jest.fn(() => () => {}) },
}));

const fetchMock = jest.fn(async () => ({ ok: true, status: 200 }));
(global as { fetch?: unknown }).fetch = fetchMock;

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined) });
  return { sfx: jest.fn(), music: band, band, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn() };
});

jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => false }));

jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());

jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconFallbackView());

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 1024, height: 768 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrapSafe = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{ui}</SafeAreaProvider>
);

describe('RoundFunPrompt & enjoyment feedback UI', () => {
  beforeEach(() => {
    mockMap.clear();
    fetchMock.mockClear();
    __resetAnalyticsForTests();
    __enableAnalyticsForTests();
  });

  it('switches between positive/negative tags, clears incompatible tags, and toggles off cleanly', () => {
    const onChange = jest.fn();
    const { getByTestId, rerender, queryByTestId } = render(
      <RoundFunPrompt rating={null} tags={[]} onChange={onChange} testIDPrefix="round-fun" />
    );

    expect(queryByTestId('round-fun-saved')).toBeNull();
    fireEvent.press(getByTestId('round-fun-up'));
    expect(onChange).toHaveBeenLastCalledWith('up', []);

    rerender(
      <RoundFunPrompt rating="up" tags={[]} onChange={onChange} testIDPrefix="round-fun" />
    );
    expect(getByTestId('round-fun-saved')).toBeTruthy();
    expect(queryByTestId('round-fun-tag-unfair_rng')).toBeNull();

    fireEvent.press(getByTestId('round-fun-tag-close_call'));
    expect(onChange).toHaveBeenLastCalledWith('up', ['close_call']);

    // Switching to thumbs down strips positive tag
    rerender(
      <RoundFunPrompt
        rating="up"
        tags={['close_call']}
        onChange={onChange}
        testIDPrefix="round-fun"
      />
    );
    fireEvent.press(getByTestId('round-fun-down'));
    expect(onChange).toHaveBeenLastCalledWith('down', []);

    // Pressing down again toggles rating back to null
    rerender(
      <RoundFunPrompt rating="down" tags={[]} onChange={onChange} testIDPrefix="round-fun" />
    );
    fireEvent.press(getByTestId('round-fun-down'));
    expect(onChange).toHaveBeenLastCalledWith(null, []);
  });
});
