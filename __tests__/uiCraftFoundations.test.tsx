import fs from 'fs';
import path from 'path';
import React from 'react';
import { Platform, Text } from 'react-native';
import { fireEvent, render, renderHook, act } from '@testing-library/react-native';
import { ReduceMotion } from 'react-native-reanimated';
import { AnimatedStar, PopIn, TactilePressable } from '@/adventure/components/ui';
import { CardstockSurface } from '@/components/CardstockSurface';
import { usePointerTilt } from '@/hooks/usePointerTilt';
import { PAPER_RIM, concentricRadius } from '@/utils/colors';
import { MODAL_MOTION, MS, SPRING } from '@/utils/motion';
import { WEB_TEXT_BALANCE, WEB_TEXT_PRETTY, isFinePointerWeb } from '@/utils/webStyle';

const mockUseSharedValue = jest.fn();
const mockWithTiming = jest.fn();
const mockWithSpring = jest.fn();
const mockCancelAnimation = jest.fn();
let mockReducedMotion = false;
let mockAppActive = true;

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    useSharedValue: (init: unknown) => { mockUseSharedValue(init); return actual.useSharedValue(init); },
    withTiming: (...args: unknown[]) => { mockWithTiming(...args); return actual.withTiming(...args); },
    withSpring: (...args: unknown[]) => { mockWithSpring(...args); return actual.withSpring(...args); },
    cancelAnimation: (...args: unknown[]) => { mockCancelAnimation(...args); return actual.cancelAnimation(...args); },
  };
});
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => mockAppActive }));

function walkTsxFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walkTsxFiles(full) : e.isFile() && e.name.endsWith('.tsx') ? [full] : [];
  });
}
const flat = (style: unknown) => Object.assign({}, ...(Array.isArray(style) ? style : [style])) as Record<string, unknown>;
const setFineWeb = (matchMedia: jest.Mock) => {
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  Object.defineProperty(globalThis, 'window', { value: { matchMedia }, configurable: true, writable: true });
};

describe('UI Craft Foundations', () => {
  const origOS = Platform.OS;
  const origWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    mockReducedMotion = false;
    mockAppActive = true;
    for (const m of [mockUseSharedValue, mockWithTiming, mockWithSpring, mockCancelAnimation]) m.mockClear();
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    if (origWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
  });

  it('computes concentricRadius accurately with rounding and minRadius clamp', () => {
    expect([concentricRadius(18, 12), concentricRadius(12, 10), concentricRadius(12, 10, 6), concentricRadius(16.4, 4)]).toEqual([6, 4, 6, 12]);
    expect(PAPER_RIM).toMatchObject({ light: 'rgba(255, 253, 245, 0.78)', dark: 'rgba(255, 253, 245, 0.16)' });
  });

  it('TactilePressable has default 4px hitSlop, interruptible spring rebound, and reduced-motion fallback', () => {
    const onPress = jest.fn();
    const { getByTestId, unmount } = render(<TactilePressable testID="tp-btn" onPress={onPress}><Text>Tap me</Text></TactilePressable>);
    const btn = getByTestId('tp-btn');
    expect(btn.props.hitSlop).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });
    expect(btn.props.accessibilityRole).toBe('button');

    fireEvent(btn, 'pressIn', {});
    expect(mockWithTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 60 }));
    fireEvent(btn, 'pressOut', {});
    expect(mockWithSpring).toHaveBeenCalledWith(0, SPRING.snappy);
    fireEvent.press(btn);
    expect(onPress).toHaveBeenCalledTimes(1);
    unmount();
    expect(mockCancelAnimation).toHaveBeenCalled();

    mockReducedMotion = true;
    mockWithSpring.mockClear();
    mockWithTiming.mockClear();
    const rm = render(<TactilePressable testID="tp-rm" onPress={onPress}><Text>Tap reduced</Text></TactilePressable>);
    fireEvent(rm.getByTestId('tp-rm'), 'pressIn', {});
    fireEvent(rm.getByTestId('tp-rm'), 'pressOut', {});
    expect(mockWithSpring).not.toHaveBeenCalled();
    expect(mockWithTiming).toHaveBeenCalledWith(0, expect.objectContaining({ reduceMotion: ReduceMotion.Never }));
  });

  it('AnimatedStar never initializes at scale(0) and animates 0.88 -> 1.18 -> 1.0 with 80ms opacity', () => {
    render(<AnimatedStar filled size={24} delay={120} color="#F5B800" />);
    expect(mockUseSharedValue.mock.calls[0][0]).toBe(0.88);
    expect(mockUseSharedValue.mock.calls[1][0]).toBe(0);
    expect(mockWithTiming).toHaveBeenCalledWith(1.18, expect.objectContaining({ duration: MS.feedback }));
    expect(mockWithSpring).toHaveBeenCalledWith(1.0, SPRING.snappy);
    expect(mockWithTiming).toHaveBeenCalledWith(1, expect.objectContaining({ duration: 80, reduceMotion: ReduceMotion.Never }));
  });

  it('PopIn applies origin-aware transformOrigin and 6px directional offset', () => {
    const { toJSON } = render(<PopIn origin="top-right"><Text>Inspector</Text></PopIn>);
    expect(flat((toJSON() as { props: { style: unknown } }).props.style).transformOrigin).toBe('top right');
    const initArgs = mockUseSharedValue.mock.calls.map(c => c[0]);
    expect(initArgs).toEqual(expect.arrayContaining([MODAL_MOTION.popInFromScale, 6, -6]));

    mockReducedMotion = true;
    mockUseSharedValue.mockClear();
    render(<PopIn origin="bottom-left"><Text>Reduced</Text></PopIn>);
    const rmInitArgs = mockUseSharedValue.mock.calls.map(c => c[0]);
    expect(rmInitArgs).not.toContain(-6);
    expect(rmInitArgs).not.toContain(6);
  });

  it('usePointerTilt enables only on web fine-pointer and disables under reduced motion', () => {
    setFineWeb(jest.fn((q: string) => ({
      matches: q.includes('hover: hover') && q.includes('pointer: fine'),
      addEventListener: jest.fn(), removeEventListener: jest.fn(),
    })));
    expect(isFinePointerWeb()).toBe(true);

    const { result, unmount } = renderHook(() => usePointerTilt({ maxDeg: 4, liftPx: 2 }));
    expect(result.current.enabled).toBe(true);
    for (const k of ['onPointerMove', 'onPointerEnter', 'onPointerLeave'] as const) {
      expect(typeof result.current.pointerHandlers[k]).toBe('function');
    }
    act(() => {
      result.current.pointerHandlers.onPointerMove?.({
        clientX: 100, clientY: 0,
        currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) },
      });
    });
    expect(result.current.ry.value).toBeCloseTo(4, 2);
    expect(result.current.rx.value).toBeCloseTo(4, 2);
    expect(result.current.lift.value).toBe(-2);
    expect(result.current.sheenX.value).toBeCloseTo(1, 2);

    act(() => { result.current.pointerHandlers.onPointerLeave?.(); });
    expect(mockWithSpring).toHaveBeenCalledWith(0, SPRING.snappy);
    unmount();
    expect(mockCancelAnimation).toHaveBeenCalled();

    mockReducedMotion = true;
    const { result: rmResult } = renderHook(() => usePointerTilt());
    expect(rmResult.current.enabled).toBe(false);
    expect(rmResult.current.pointerHandlers).toEqual({});
  });

  it('CardstockSurface renders 1px papercraft top-edge catchlight and web fine-pointer sheen', () => {
    const { getByTestId, queryByTestId } = render(
      <CardstockSurface testID="surface-light" tone="light" borderRadius={14} tilt><Text>Cardstock Content</Text></CardstockSurface>
    );
    const rim = getByTestId('surface-light-rim');
    expect(rim.props.pointerEvents).toBe('none');
    expect(flat(rim.props.style)).toMatchObject({ height: 1, backgroundColor: PAPER_RIM.light });
    expect(queryByTestId('surface-light-sheen')).toBeNull();

    setFineWeb(jest.fn(() => ({ matches: true })));
    const webDark = render(
      <CardstockSurface testID="surface-dark" tone="dark" borderRadius={12} tilt><Text>Dark Walnut</Text></CardstockSurface>
    );
    expect(flat(webDark.getByTestId('surface-dark-rim').props.style).backgroundColor).toBe(PAPER_RIM.dark);
    expect(webDark.getByTestId('surface-dark-sheen')).toBeTruthy();
    expect(WEB_TEXT_BALANCE === undefined || typeof WEB_TEXT_BALANCE === 'object').toBe(true);
    expect(WEB_TEXT_PRETTY === undefined || typeof WEB_TEXT_PRETTY === 'object').toBe(true);
  });

  it('static guardrails: zero transition: all in src/**/*.tsx and craft CSS present in app/+html.tsx', () => {
    const root = path.resolve(__dirname, '..');
    const tsxFiles = walkTsxFiles(path.join(root, 'src'));
    expect(tsxFiles.length).toBeGreaterThan(20);
    expect(tsxFiles.filter(f => /transition\s*:\s*['"]all['"]/i.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(root, f))).toEqual([]);

    const htmlSrc = fs.readFileSync(path.join(root, 'app/+html.tsx'), 'utf8');
    for (const token of ['id="nshapes-craft-css"', '-webkit-font-smoothing: antialiased', 'touch-action: manipulation', '@media (hover: hover) and (pointer: fine)']) {
      expect(htmlSrc).toContain(token);
    }
    expect(htmlSrc).not.toMatch(/transition\s*:\s*all\b/i);
  });
});
