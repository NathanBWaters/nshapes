import React from 'react';
import { StyleSheet } from 'react-native';
import { act,render,renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';

import PointingHand,{ pointingHandRippleOpacity } from '@/spotlight/PointingHand';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrapSafe = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INITIAL_METRICS}>{node}</SafeAreaProvider>
);

const flattenStyle = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

describe('Shared UI, Social, Spotlight & Papercraft Animation Principles', () => {

  it('PointingHand ripple envelope is 0 at rest/approach (p=0) and wrap (p=1), blooming on fingertip contact', () => {
    expect(pointingHandRippleOpacity(0)).toBe(0);
    expect(pointingHandRippleOpacity(0.0005)).toBe(0);
    expect(pointingHandRippleOpacity(1)).toBe(0);
    expect(pointingHandRippleOpacity(0.9995)).toBe(0);
    expect(pointingHandRippleOpacity(0.25)).toBeGreaterThan(0.7);
    expect(pointingHandRippleOpacity(0.5)).toBeGreaterThan(0.5);

    const view = render(<PointingHand x={120} y={240} direction="down" active />);
    expect(view.getByTestId('spotlight-pointing-hand')).toBeTruthy();
    view.unmount();
  });

  it('useGuardedFrameCallback does not race FrameCallbackRegistryJS or spawn 0ms fake-timer loops in Jest', () => {
    jest.useFakeTimers();
    try {
      const cb = jest.fn(() => {
        'worklet';
      });
      const active = true;
      const { unmount } = renderHook(() => useGuardedFrameCallback(cb, active, 'test-fake-timer-safety'));
      expect(() => {
        act(() => {
          jest.advanceTimersByTime(500);
        });
      }).not.toThrow();
      expect(jest.getTimerCount()).toBe(0);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
