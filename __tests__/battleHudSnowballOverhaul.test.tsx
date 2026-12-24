import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { HpBar,hpSegmentCount } from '@/components/battle/HpBar';
import { AnchorsProvider,useAnchors } from '@/fx/anchors';
import { __setAppActiveForTests } from '@/utils/appLifecycle';

const mockBandCue = jest.fn();
jest.mock('@/audio', () => ({
  band: { cue: (...a: unknown[]) => mockBandCue(...a), inFight: false, gridMs: 62.5 },
  sfx: jest.fn(),
  sound: { play: jest.fn() },
}));

const reanimCalls = {
  withSpring: [] as unknown[][],
  withSequence: [] as unknown[][],
  withRepeat: [] as unknown[][],
  cancelAnimation: [] as unknown[][],
};
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withSpring: (...a: unknown[]) => { reanimCalls.withSpring.push(a); return actual.withSpring(...a); },
    withSequence: (...a: unknown[]) => { reanimCalls.withSequence.push(a); return actual.withSequence(...a); },
    withRepeat: (...a: unknown[]) => { reanimCalls.withRepeat.push(a); return actual.withRepeat(...a); },
    cancelAnimation: (...a: unknown[]) => { reanimCalls.cancelAnimation.push(a); return actual.cancelAnimation(...a); },
  };
});

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const clearReanim = () => {
  reanimCalls.withSpring.length = 0;
  reanimCalls.withSequence.length = 0;
  reanimCalls.withRepeat.length = 0;
  reanimCalls.cancelAnimation.length = 0;
};

const BeltHost: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const anchors = useAnchors();
  return <AnchorsProvider value={anchors}>{children}</AnchorsProvider>;
};

describe('Battle HUD & Snowball Playtest Overhaul (Lane 3)', () => {
  beforeEach(() => {
    clearReanim();
    mockBandCue.mockClear();
    __setAppActiveForTests(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    __setAppActiveForTests(true);
  });

  describe('3. Brighter red segmented enemy HP bar', () => {
    it('scales adaptive segment counts cleanly and adds major boss dividers', () => {
      expect([
        hpSegmentCount(40),
        hpSegmentCount(120),
        hpSegmentCount(300),
        hpSegmentCount(600),
        hpSegmentCount(1500),
        hpSegmentCount(200, true),
      ]).toEqual([4, 5, 6, 8, 10, 10]);

      const high = render(<HpBar hp={80} max={100} />);
      expect(StyleSheet.flatten(high.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#EF3B36');
      expect(high.getByTestId('run-foe-hp-segments')).toBeTruthy();
      expect(high.getByTestId('run-foe-hp-tick-1')).toBeTruthy();
      expect(high.getByTestId('run-foe-hp-tick-4')).toBeTruthy();
      expect(high.queryByTestId('run-foe-hp-tick-5')).toBeNull();
      high.unmount();

      const mid = render(<HpBar hp={40} max={100} />);
      expect(StyleSheet.flatten(mid.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#F9572A');
      mid.unmount();

      const low = render(<HpBar hp={20} max={100} isBoss />);
      expect(StyleSheet.flatten(low.getByTestId('run-foe-hp-fill').props.style).backgroundColor).toBe('#E11D48');
      expect(low.getByTestId('run-foe-hp-tick-major-5')).toBeTruthy();
      low.unmount();

      const endless = render(<HpBar hp={100} max={100} endless />);
      expect(endless.queryByTestId('run-foe-hp-segments')).toBeNull();
      endless.unmount();
    });
  });
});
