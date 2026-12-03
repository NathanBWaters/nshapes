import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RollingNumber } from '@/components/RollingNumber';
import FightReplay from '@/adventure/components/FightReplay';
import {
  Ring,
  RING_TIMING,
  Sparkles,
  SPARKLE_TIMING,
  Sweep,
  SWEEP_TIMING,
} from '@/adventure/fx/visuals';
import type { FightReplayData } from '@/adventure/history';
import { MONO_FONT } from '@/utils/fonts';
import { ACCESSIBLE, MS, STAGGER } from '@/utils/motion';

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

const sampleReplay: FightReplayData = {
  levelId: '1-4',
  foeName: 'Meadow Badger',
  fighter: 'Orange Tabby',
  status: 'won',
  endReason: 'defeated',
  totalDamage: 95,
  matches: 2,
  mistakes: 0,
  elapsedMs: 14500,
  maxHearts: 5,
  weapons: ['blast-powder'],
  weaponBuilds: {},
  equippedEvolutions: {},
  skillNodes: [],
  passives: [],
  log: [
    {
      t: 4200,
      wave: 0,
      kind: 'set',
      damage: 40,
      setDamage: 24,
      coins: 5,
      hearts: 5,
      heartsDelta: 0,
      foeHp: 55,
      foeMaxHp: 95,
      lines: [
        { type: 'hit', amount: 16, text: 'Blast Powder', source: 'Blast Powder', sourceRef: 'weapon:blast-powder' },
      ],
    },
    {
      t: 14500,
      wave: 0,
      kind: 'set',
      damage: 55,
      setDamage: 35,
      coins: 8,
      hearts: 5,
      heartsDelta: 0,
      foeHp: 0,
      foeMaxHp: 95,
      lines: [
        { type: 'hit', amount: 20, text: 'Blast Powder', source: 'Blast Powder', sourceRef: 'weapon:blast-powder' },
      ],
    },
  ],
};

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

describe('FightReplay motion, copy-morph & tabular-nums', () => {
  beforeEach(() => {
    mockUseReducedMotion.mockReturnValue(false);
    mockCopyToClipboard.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders cleanly, triggers onClose from header button, and unmounts cleanly on close even if replay clears', () => {
    const onClose = jest.fn();
    const view = render(wrap(<FightReplay replay={sampleReplay} visible onClose={onClose} />));

    expect(view.getByTestId('fight-replay')).toBeTruthy();
    expect(view.getByTestId('replay-inspector-body')).toBeTruthy();

    // Check tabular-nums on clock and percentage readouts
    const rowTime = view.getByTestId('replay-row-0').findByProps({ children: '0:04' });
    expect(StyleSheet.flatten(rowTime.props.style).fontVariant).toEqual(['tabular-nums']);

    // Expand series breakdown and move line breakdown
    fireEvent.press(view.getByTestId('replay-total-set'));
    fireEvent.press(view.getByTestId('replay-line-0'));
    expect(view.getByTestId('replay-line-about-0')).toBeTruthy();

    fireEvent.press(view.getByTestId('fight-replay-close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Mirrors BattleHistory closing while clearing replay simultaneously
    view.rerender(wrap(<FightReplay replay={undefined} visible={false} onClose={onClose} />));
    expect(view.queryByTestId('fight-replay')).toBeNull();
  });

  it('morphs Copy Debug JSON into Copied! teal pill and resets cleanly', async () => {
    jest.useFakeTimers();
    const view = render(wrap(<FightReplay replay={sampleReplay} visible onClose={jest.fn()} />));

    const copyBtn = view.getByTestId('replay-copy-json');
    expect(copyBtn.props.accessibilityLabel).toBe('Copy log as JSON');
    expect(copyBtn.props.accessibilityState).toEqual({ selected: false });
    expect(view.getByTestId('replay-copy-icon')).toBeTruthy();
    expect(view.getByTestId('replay-check-icon')).toBeTruthy();

    await act(async () => {
      fireEvent.press(copyBtn);
    });

    expect(mockCopyToClipboard).toHaveBeenCalledTimes(1);
    const updatedBtn = view.getByTestId('replay-copy-json');
    expect(updatedBtn.props.accessibilityLabel).toBe('Copied!');
    expect(updatedBtn.props.accessibilityState).toEqual({ selected: true });
    expect(view.getByText('Copied!')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1600);
    });
    expect(view.getByTestId('replay-copy-json').props.accessibilityLabel).toBe('Copy log as JSON');
    view.unmount();
  });
});

describe('Tokenized visuals (board-sweep, aura-save, board-sparkles)', () => {
  beforeEach(() => {
    mockUseReducedMotion.mockReturnValue(false);
  });

  it('exports tokenized timing tables from motion tokens', () => {
    expect(SWEEP_TIMING.durationMs).toBe(MS.move);
    expect(SWEEP_TIMING.reducedDurationMs).toBe(ACCESSIBLE.fadeMs * 2);
    expect(RING_TIMING.durationMs).toBe(MS.move);
    expect(RING_TIMING.reducedDurationMs).toBe(ACCESSIBLE.fadeMs * 2);
    expect(SPARKLE_TIMING.durationMs).toBe(MS.panel);
    expect(SPARKLE_TIMING.staggerMs).toBe(STAGGER.item);
  });

  it('renders Sweep, Ring, and Sparkles cleanly under both normal and reduced motion', () => {
    const rect = { x: 10, y: 20, w: 300, h: 200 };
    const normalSweep = render(<Sweep rect={rect} kind="gold" />);
    expect(normalSweep.getByTestId('fx-sweep')).toBeTruthy();
    normalSweep.unmount();

    const normalRing = render(<Ring at={{ x: 60, y: 80 }} size={72} color="#16AA98" />);
    expect(normalRing.getByTestId('fx-ring')).toBeTruthy();
    normalRing.unmount();

    const normalSparkles = render(<Sparkles rect={rect} color="#FFDE00" />);
    expect(normalSparkles.getAllByTestId('fx-sparkle')).toHaveLength(3);
    normalSparkles.unmount();

    mockUseReducedMotion.mockReturnValue(true);

    const reducedSweep = render(<Sweep rect={rect} kind="dark" />);
    expect(reducedSweep.getByTestId('fx-sweep')).toBeTruthy();
    reducedSweep.unmount();

    const reducedRing = render(<Ring at={{ x: 60, y: 80 }} size={72} color="#16AA98" />);
    expect(reducedRing.getByTestId('fx-ring')).toBeTruthy();
    reducedRing.unmount();

    const reducedSparkles = render(<Sparkles rect={rect} color="#FFDE00" />);
    expect(reducedSparkles.getAllByTestId('fx-sparkle')).toHaveLength(3);
    reducedSparkles.unmount();
  });
});
