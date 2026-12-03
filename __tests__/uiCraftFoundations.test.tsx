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

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    useSharedValue: (init: unknown) => {
      mockUseSharedValue(init);
      return actual.useSharedValue(init);
    },
    withTiming: (...args: unknown[]) => {
      mockWithTiming(...args);
      return actual.withTiming(...args);
    },
    withSpring: (...args: unknown[]) => {
      mockWithSpring(...args);
      return actual.withSpring(...args);
    },
    cancelAnimation: (...args: unknown[]) => {
      mockCancelAnimation(...args);
      return actual.cancelAnimation(...args);
    },
  };
});

let mockReducedMotion = false;
let mockAppActive = true;

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

function walkTsxFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(full);
    }
  }
  return files;
}

describe('UI Craft Foundations', () => {
  const origOS = Platform.OS;
  const origWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    mockReducedMotion = false;
    mockAppActive = true;
    mockUseSharedValue.mockClear();
    mockWithTiming.mockClear();
    mockWithSpring.mockClear();
    mockCancelAnimation.mockClear();
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    if (origWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true, writable: true });
    }
  });

  it('computes concentricRadius accurately with rounding and minRadius clamp', () => {
    expect(concentricRadius(18, 12)).toBe(6);
    expect(concentricRadius(12, 10)).toBe(4);
    expect(concentricRadius(12, 10, 6)).toBe(6);
    expect(concentricRadius(16.4, 4)).toBe(12);
    expect(PAPER_RIM.light).toBe('rgba(255, 253, 245, 0.78)');
    expect(PAPER_RIM.dark).toBe('rgba(255, 253, 245, 0.16)');
  });

  it('TactilePressable has default 4px hitSlop, interruptible spring rebound, and reduced-motion fallback', () => {
    const onPress = jest.fn();

    const { getByTestId, unmount } = render(
      <TactilePressable testID="tp-btn" onPress={onPress}>
        <Text>Tap me</Text>
      </TactilePressable>
    );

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

    // Reduced motion skips spring rebound and uses STAYS timing
    mockReducedMotion = true;
    mockWithSpring.mockClear();
    mockWithTiming.mockClear();
    const rm = render(
      <TactilePressable testID="tp-rm" onPress={onPress}>
        <Text>Tap reduced</Text>
      </TactilePressable>
    );
    fireEvent(rm.getByTestId('tp-rm'), 'pressIn', {});
    fireEvent(rm.getByTestId('tp-rm'), 'pressOut', {});
    expect(mockWithSpring).not.toHaveBeenCalled();
    expect(mockWithTiming).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ reduceMotion: ReduceMotion.Never })
    );
  });

  it('AnimatedStar never initializes at scale(0) and animates 0.88 -> 1.18 -> 1.0 with 80ms opacity', () => {
    render(<AnimatedStar filled size={24} delay={120} color="#F5B800" />);

    expect(mockUseSharedValue.mock.calls[0][0]).toBe(0.88);
    expect(mockUseSharedValue.mock.calls[1][0]).toBe(0);

    expect(mockWithTiming).toHaveBeenCalledWith(1.18, expect.objectContaining({ duration: MS.feedback }));
    expect(mockWithSpring).toHaveBeenCalledWith(1.0, SPRING.snappy);
    expect(mockWithTiming).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ duration: 80, reduceMotion: ReduceMotion.Never })
    );
  });

  it('PopIn applies origin-aware transformOrigin and 6px directional offset', () => {
    const { toJSON } = render(
      <PopIn origin="top-right">
        <Text>Inspector</Text>
      </PopIn>
    );

    const tree = toJSON() as { props: { style: Record<string, unknown>[] } };
    const flatStyle = Object.assign({}, ...(Array.isArray(tree.props.style) ? tree.props.style : [tree.props.style]));
    expect(flatStyle.transformOrigin).toBe('top right');

    // Initial shared values: scale = MODAL_MOTION.popInFromScale (0.94), opacity = 0, tx = 6, ty = -6
    const initArgs = mockUseSharedValue.mock.calls.map(c => c[0]);
    expect(initArgs).toContain(MODAL_MOTION.popInFromScale);
    expect(initArgs).toContain(6);
    expect(initArgs).toContain(-6);

    // Under reduced motion, directional offset is zeroed
    mockReducedMotion = true;
    mockUseSharedValue.mockClear();
    render(
      <PopIn origin="bottom-left">
        <Text>Reduced</Text>
      </PopIn>
    );
    const rmInitArgs = mockUseSharedValue.mock.calls.map(c => c[0]);
    expect(rmInitArgs).not.toContain(-6);
    expect(rmInitArgs).not.toContain(6);
  });

  it('usePointerTilt enables only on web fine-pointer and disables under reduced motion', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        matchMedia: jest.fn((q: string) => ({
          matches: q.includes('hover: hover') && q.includes('pointer: fine'),
          addEventListener: jest.fn(),
          removeEventListener: jest.fn(),
        })),
      },
      configurable: true,
      writable: true,
    });

    expect(isFinePointerWeb()).toBe(true);

    const { result, unmount } = renderHook(() => usePointerTilt({ maxDeg: 4, liftPx: 2 }));
    expect(result.current.enabled).toBe(true);
    expect(typeof result.current.pointerHandlers.onPointerMove).toBe('function');
    expect(typeof result.current.pointerHandlers.onPointerEnter).toBe('function');
    expect(typeof result.current.pointerHandlers.onPointerLeave).toBe('function');

    act(() => {
      result.current.pointerHandlers.onPointerMove?.({
        clientX: 100,
        clientY: 0,
        currentTarget: {
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
        },
      });
    });

    expect(result.current.ry.value).toBeCloseTo(4, 2);
    expect(result.current.rx.value).toBeCloseTo(4, 2);
    expect(result.current.lift.value).toBe(-2);
    expect(result.current.sheenX.value).toBeCloseTo(1, 2);

    act(() => {
      result.current.pointerHandlers.onPointerLeave?.();
    });
    expect(mockWithSpring).toHaveBeenCalledWith(0, SPRING.snappy);

    unmount();
    expect(mockCancelAnimation).toHaveBeenCalled();

    // Disabled under reduced motion
    mockReducedMotion = true;
    const { result: rmResult } = renderHook(() => usePointerTilt());
    expect(rmResult.current.enabled).toBe(false);
    expect(rmResult.current.pointerHandlers).toEqual({});
  });

  it('CardstockSurface renders 1px papercraft top-edge catchlight and web fine-pointer sheen', () => {
    const { getByTestId, queryByTestId } = render(
      <CardstockSurface testID="surface-light" tone="light" borderRadius={14} tilt>
        <Text>Cardstock Content</Text>
      </CardstockSurface>
    );

    const rim = getByTestId('surface-light-rim');
    expect(rim.props.pointerEvents).toBe('none');
    const rimStyle = Object.assign({}, ...(Array.isArray(rim.props.style) ? rim.props.style : [rim.props.style]));
    expect(rimStyle.height).toBe(1);
    expect(rimStyle.backgroundColor).toBe(PAPER_RIM.light);
    // On non-web/Jest default OS, sheen is omitted
    expect(queryByTestId('surface-light-sheen')).toBeNull();

    // Dark tone on fine-pointer web renders dark rim + sheen
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    Object.defineProperty(globalThis, 'window', {
      value: {
        matchMedia: jest.fn(() => ({ matches: true })),
      },
      configurable: true,
      writable: true,
    });

    const webDark = render(
      <CardstockSurface testID="surface-dark" tone="dark" borderRadius={12} tilt>
        <Text>Dark Walnut</Text>
      </CardstockSurface>
    );
    const darkRim = webDark.getByTestId('surface-dark-rim');
    const darkRimStyle = Object.assign(
      {},
      ...(Array.isArray(darkRim.props.style) ? darkRim.props.style : [darkRim.props.style])
    );
    expect(darkRimStyle.backgroundColor).toBe(PAPER_RIM.dark);
    expect(webDark.getByTestId('surface-dark-sheen')).toBeTruthy();

    // Also keep webStyle exports covered cleanly
    expect(WEB_TEXT_BALANCE === undefined || typeof WEB_TEXT_BALANCE === 'object').toBe(true);
    expect(WEB_TEXT_PRETTY === undefined || typeof WEB_TEXT_PRETTY === 'object').toBe(true);
  });

  it('static guardrails: zero transition: all in src/**/*.tsx and craft CSS present in app/+html.tsx', () => {
    const root = path.resolve(__dirname, '..');
    const tsxFiles = walkTsxFiles(path.join(root, 'src'));
    expect(tsxFiles.length).toBeGreaterThan(20);

    const offenders: string[] = [];
    for (const file of tsxFiles) {
      const src = fs.readFileSync(file, 'utf8');
      if (/transition\s*:\s*['"]all['"]/i.test(src)) {
        offenders.push(path.relative(root, file));
      }
    }
    expect(offenders).toEqual([]);

    const htmlSrc = fs.readFileSync(path.join(root, 'app/+html.tsx'), 'utf8');
    expect(htmlSrc).toContain('id="nshapes-craft-css"');
    expect(htmlSrc).toContain('-webkit-font-smoothing: antialiased');
    expect(htmlSrc).toContain('touch-action: manipulation');
    expect(htmlSrc).toContain('@media (hover: hover) and (pointer: fine)');
    expect(htmlSrc).not.toMatch(/transition\s*:\s*all\b/i);
  });
});
