/**
 * Tests for Ink-Doodle self-drawing SVG stroke primitives (`src/components/InkStrokeDraw.tsx`).
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { Svg } from 'react-native-svg';
import {
  AnimatedInkCheck,
  AnimatedInkLine,
  INK_CHECK_LENGTH,
  inkLineLength,
} from '@/components/InkStrokeDraw';
import { EASE, MS, STAYS, reducedMs } from '@/utils/motion';

const mockCancelAnimation = jest.fn((..._args: unknown[]) => undefined);
const mockWithTiming = jest.fn((toValue: unknown, ..._rest: unknown[]) => toValue);
const mockWithDelay = jest.fn((_delayMs: number, next: unknown, ..._rest: unknown[]) => next);

jest.mock('react-native-reanimated', () => {
  const mock = require('react-native-reanimated/mock');
  return {
    __esModule: true,
    ...mock,
    cancelAnimation: (...args: unknown[]) => mockCancelAnimation(...args),
    withTiming: (toValue: unknown, ...rest: unknown[]) => mockWithTiming(toValue, ...rest),
    withDelay: (delayMs: number, next: unknown, ...rest: unknown[]) => mockWithDelay(delayMs, next, ...rest),
  };
});

let mockSystemReduced = false;
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockSystemReduced,
}));

describe('InkStrokeDraw primitives', () => {
  beforeEach(() => {
    mockSystemReduced = false;
    mockCancelAnimation.mockClear();
    mockWithTiming.mockClear();
    mockWithDelay.mockClear();
  });

  it('computes deterministic geometry and clamps degenerate zero-length lines to >= 1', () => {
    expect(inkLineLength(0, 0, 30, 40)).toBe(50);
    expect(inkLineLength(12, 18, 12, 18)).toBe(1);
    expect(inkLineLength(-10, 5, 20, 5)).toBe(30);
    expect(INK_CHECK_LENGTH).toBeGreaterThan(20);
    expect(Number.isInteger(INK_CHECK_LENGTH)).toBe(true);
  });

  it('renders AnimatedInkLine in normal mode with EASE.enter and MS.move defaults, and cancels animations on unmount', () => {
    const view = render(
      <Svg width={120} height={120}>
        <AnimatedInkLine
          testID="ink-line"
          x1={10}
          y1={20}
          x2={70}
          y2={100}
          stroke="#FFDE00"
          strokeWidth={5}
        />
      </Svg>
    );

    const line = view.getByTestId('ink-line');
    expect(line.props.x1).toBe(10);
    expect(line.props.y1).toBe(20);
    expect(line.props.x2).toBe(70);
    expect(line.props.y2).toBe(100);
    expect(line.props.stroke).toBe('#FFDE00');
    expect(line.props.strokeWidth).toBe(5);
    expect(line.props.strokeLinecap).toBe('round');
    expect(line.props.strokeDasharray).toEqual([100, 100]);

    expect(mockWithTiming).toHaveBeenCalledWith(0, {
      duration: MS.move,
      easing: EASE.enter,
    });
    expect(mockWithDelay).not.toHaveBeenCalled();

    mockCancelAnimation.mockClear();
    view.unmount();
    expect(mockCancelAnimation).toHaveBeenCalledTimes(2);
  });

  it('supports delayMs and active={false} on AnimatedInkLine without leaking timers or loops', () => {
    const view = render(
      <Svg width={100} height={100}>
        <AnimatedInkLine
          testID="ink-line-delayed"
          x1={0}
          y1={0}
          x2={60}
          y2={80}
          stroke="#16AA98"
          strokeWidth={4}
          durationMs={420}
          delayMs={700}
          active={false}
        />
      </Svg>
    );

    const inactiveLine = view.getByTestId('ink-line-delayed');
    expect(inactiveLine.props.animatedProps).toEqual({
      strokeDashoffset: 100,
      strokeOpacity: 0,
    });
    expect(mockWithTiming).not.toHaveBeenCalled();

    view.rerender(
      <Svg width={100} height={100}>
        <AnimatedInkLine
          testID="ink-line-delayed"
          x1={0}
          y1={0}
          x2={60}
          y2={80}
          stroke="#16AA98"
          strokeWidth={4}
          durationMs={420}
          delayMs={700}
          active
        />
      </Svg>
    );

    expect(mockWithTiming).toHaveBeenCalledWith(0, {
      duration: 420,
      easing: EASE.enter,
    });
    expect(mockWithDelay).toHaveBeenCalledWith(700, 0);

    mockCancelAnimation.mockClear();
    view.unmount();
    expect(mockCancelAnimation).toHaveBeenCalledTimes(2);
  });

  it('renders AnimatedInkLine in reduced-motion mode with strokeDashoffset=0 immediately and STAYS opacity fade', () => {
    const view = render(
      <Svg width={100} height={100}>
        <AnimatedInkLine
          testID="ink-line-reduced"
          x1={5}
          y1={5}
          x2={45}
          y2={35}
          stroke="#FFDE00"
          strokeWidth={6}
          delayMs={180}
          reduced
        />
      </Svg>
    );

    const line = view.getByTestId('ink-line-reduced');
    expect(line.props.animatedProps.strokeDashoffset).toBe(0);
    expect(mockWithTiming).toHaveBeenCalledWith(1, {
      duration: reducedMs(MS.quick),
      easing: EASE.ui,
      ...STAYS,
    });
    expect(mockWithDelay).toHaveBeenCalledWith(180, 1, STAYS.reduceMotion);
  });

  it('renders AnimatedInkCheck in normal and reduced-motion modes and cleans up on unmount', () => {
    const view = render(
      <AnimatedInkCheck
        testID="ink-check"
        size={16}
        color="#0F766E"
        strokeWidth={3}
        delayMs={400}
      />
    );

    const svg = view.getByTestId('ink-check');
    expect(svg.props.width).toBe(16);
    expect(svg.props.height).toBe(16);
    expect(svg.props.viewBox).toBe('0 0 24 24');
    expect(mockWithTiming).toHaveBeenCalledWith(0, {
      duration: MS.move,
      easing: EASE.enter,
    });

    // Fallback to system reduced motion when `reduced` prop is omitted
    mockSystemReduced = true;
    mockWithTiming.mockClear();
    view.rerender(
      <AnimatedInkCheck
        testID="ink-check"
        size={16}
        color="#0F766E"
        strokeWidth={3}
      />
    );
    expect(mockWithTiming).toHaveBeenCalledWith(1, {
      duration: reducedMs(MS.quick),
      easing: EASE.ui,
      ...STAYS,
    });

    mockCancelAnimation.mockClear();
    view.unmount();
    expect(mockCancelAnimation).toHaveBeenCalledTimes(2);
  });
});
