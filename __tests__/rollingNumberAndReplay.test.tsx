import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RollingNumber } from '@/components/RollingNumber';
import { MONO_FONT } from '@/utils/fonts';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());

const mockUseReducedMotion = jest.fn(() => false);
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockUseReducedMotion(),
}));

const mockCopyToClipboard = jest.fn<Promise<boolean>, [string]>(async () => true);
jest.mock('@/utils/clipboard', () => ({
  copyToClipboard: (text: string) => mockCopyToClipboard(text),
}));

jest.mock('@/audio', () => {
  const band = new Proxy(
    {},
    {
      get: (_t, key) => (key === 'inFight' ? false : key === 'gridMs' ? 62.5 : () => undefined),
    }
  );
  return { band, sfx: () => undefined, sound: { play: () => undefined } };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return ReactActual.createElement(
      RNView,
      { testID: `icon-${name}` },
      ReactActual.createElement(RNText, null, name)
    );
  };
});

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider
    initialMetrics={{
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    }}
  >
    {node}
  </SafeAreaProvider>
);

describe('RollingNumber', () => {
  beforeEach(() => {
    mockUseReducedMotion.mockReturnValue(false);
  });

  it('renders with MONO_FONT, tabular-nums, and custom formatting', () => {
    const view = render(
      <RollingNumber testID="rolling-val" value={1250} format={n => `${n.toLocaleString()}¢`} />
    );
    const node = view.getByTestId('rolling-val');
    expect(node).toHaveTextContent('1,250¢');
    const flat = StyleSheet.flatten(node.props.style);
    expect(flat.fontFamily).toBe(MONO_FONT);
    expect(flat.fontVariant).toEqual(['tabular-nums']);
  });

  it('updates immediately under useReducedMotion even when instant=false', () => {
    mockUseReducedMotion.mockReturnValue(true);
    const view = render(
      <RollingNumber testID="rolling-reduced" value={10} instant={false} popOnChange />
    );
    expect(view.getByTestId('rolling-reduced')).toHaveTextContent('10');

    view.rerender(
      <RollingNumber testID="rolling-reduced" value={250} instant={false} popOnChange />
    );
    expect(view.getByTestId('rolling-reduced')).toHaveTextContent('250');
    view.unmount();
  });

  it('updates cleanly with popOnChange in test mode and handles non-finite inputs safely', () => {
    const view = render(<RollingNumber testID="rolling-pop" value={Number.NaN} popOnChange />);
    expect(view.getByTestId('rolling-pop')).toHaveTextContent('0');
    view.rerender(<RollingNumber testID="rolling-pop" value={42} popOnChange />);
    expect(view.getByTestId('rolling-pop')).toHaveTextContent('42');
    view.unmount();
  });
});
