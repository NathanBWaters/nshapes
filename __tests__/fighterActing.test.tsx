import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import MainMenu from '@/components/MainMenu';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { FighterBuildAura, deriveBuildTheme } from '@/components/fighters/FighterBuildAura';
import { FighterEffectsOverlay } from '@/components/fighters/FighterEffectsOverlay';
import {
  getFighterMassClass,
  getFighterPersonality,
} from '@/components/fighters/fighterRegistry';
import {
  ACCESSIBLE,
  HIT,
  MODAL_MOTION,
  OVERLAP,
  SPRITE_TX,
} from '@/utils/motion';

const mockWithTiming = jest.fn();
const mockWithDelay = jest.fn();
const mockWithRepeat = jest.fn();
const mockCancelAnimation = jest.fn();
let mockAppActive = true;
let mockReducedMotion = false;
let mockFrameCallbackCalls: boolean[] = [];

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    default: (props: { name: string }) =>
      ReactActual.createElement(View, { accessibilityLabel: `icon-${props.name}` }),
  };
});

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: (
    _cb: (info: { timeSincePreviousFrame: number | null }) => void,
    autostart = true
  ) => {
    const active = Boolean(autostart) && mockAppActive;
    mockFrameCallbackCalls.push(active);
    return { setActive: jest.fn(), callbackId: 0, isActive: active };
  },
}));

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withTiming: (...args: unknown[]) => {
      mockWithTiming(...args);
      return actual.withTiming(...args);
    },
    withDelay: (...args: unknown[]) => {
      mockWithDelay(...args);
      return actual.withDelay(...args);
    },
    withRepeat: (...args: unknown[]) => {
      mockWithRepeat(...args);
      return actual.withRepeat(...args);
    },
    cancelAnimation: (...args: unknown[]) => {
      mockCancelAnimation(...args);
      return actual.cancelAnimation(...args);
    },
    useAnimatedStyle: (fn: () => Record<string, unknown>, ...rest: unknown[]) => {
      return actual.useAnimatedStyle(fn, ...rest);
    },
  };
});

describe('Lane 1 — Hero Fighter Mass Classes, Lightweight Breath & Polish', () => {
  beforeEach(() => {
    mockAppActive = true;
    mockReducedMotion = false;
    mockFrameCallbackCalls = [];
    mockWithTiming.mockClear();
    mockWithDelay.mockClear();
    mockWithRepeat.mockClear();
    mockCancelAnimation.mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('2. Mass Classes', () => {
    it('assigns exact Disney-12 mass classes to core fighters', () => {
      expect(getFighterMassClass('Orange Tabby')).toBe('standard');
      expect(getFighterMassClass('Sly Fox')).toBe('nimble');
      expect(getFighterMassClass('Panda')).toBe('heavy');
      expect(getFighterMassClass('Corgi')).toBe('nimble');
      expect(getFighterMassClass('Emperor Penguin')).toBe('standard');
      expect(getFighterMassClass('Axolotl')).toBe('standard');
      expect(getFighterMassClass('Unknown')).toBe('standard');
    });
  });

  describe('3. Living Lightweight Breath & Animated Streak Pill / Frame Highlight (`FighterAvatar.tsx`)', () => {
    it('runs battery-safe GPU-only lightweight breathing with ZERO active frame loops and cancels on unmount', () => {
      const { unmount } = render(
        <FighterAvatar character="Corgi" size={56} lightweight animate={true} testID="lw-corgi" />
      );

      // Every useGuardedFrameCallback registered in lightweight mode MUST be inactive (0 frame loops!)
      expect(mockFrameCallbackCalls.every((active) => active === false)).toBe(true);
      // GPU-only withRepeat breathing started
      expect(mockWithRepeat).toHaveBeenCalled();

      mockCancelAnimation.mockClear();
      unmount();
      expect(mockCancelAnimation).toHaveBeenCalled();
    });

    it('halts lightweight breathing immediately when app is backgrounded or reduced motion is enabled', () => {
      mockReducedMotion = true;
      const reducedView = render(
        <FighterAvatar character="Orange Tabby" size={56} lightweight animate={true} />
      );
      expect(mockWithRepeat).not.toHaveBeenCalled();
      reducedView.unmount();

      mockReducedMotion = false;
      mockAppActive = false;
      const bgView = render(
        <FighterAvatar character="Orange Tabby" size={56} lightweight animate={true} />
      );
      expect(mockWithRepeat).not.toHaveBeenCalled();
      bgView.unmount();
    });

    it('animates framed 3x streak pill & frame highlight cleanly on enter and keeps badge mounted during exit', () => {
      jest.useFakeTimers();
      const { queryByTestId, getByTestId, rerender } = render(
        <FighterAvatar character="Orange Tabby" size={72} framed streak={0} />
      );
      expect(queryByTestId('fighter-streak-badge')).toBeNull();
      expect(queryByTestId('fighter-frame-highlight')).toBeNull();

      // Enter streak 3x: badge and frame highlight mount with overlapping action delay (`OVERLAP.primaryMs`)
      mockWithDelay.mockClear();
      rerender(<FighterAvatar character="Orange Tabby" size={72} framed streak={3} />);
      expect(getByTestId('fighter-streak-badge')).toBeTruthy();
      expect(getByTestId('fighter-frame-highlight')).toBeTruthy();
      expect(mockWithDelay.mock.calls.some(([ms]) => ms === OVERLAP.primaryMs)).toBe(true);

      // Exit streak back to 0: stays mounted during `MODAL_MOTION.exitMs` exit animation, then unmounts cleanly!
      rerender(<FighterAvatar character="Orange Tabby" size={72} framed streak={0} />);
      expect(queryByTestId('fighter-streak-badge')).toBeTruthy();

      act(() => {
        jest.advanceTimersByTime(MODAL_MOTION.exitMs + OVERLAP.primaryMs + 32);
      });
      expect(queryByTestId('fighter-streak-badge')).toBeNull();
      expect(queryByTestId('fighter-frame-highlight')).toBeNull();
    });
  });

  describe('4. FighterBuildAura Lifecycle & Storybook Polish (`FighterBuildAura.tsx`)', () => {
    it('animates strictly when active & unreduced, cancels on unmount, and keeps static aura under reduced motion', () => {
      const theme = deriveBuildTheme(['flint_spark'], 1);
      expect(theme).not.toBeNull();

      const activeView = render(<FighterBuildAura theme={theme} size={50} />);
      expect(activeView.getByTestId('fighter-build-aura')).toBeTruthy();
      expect(mockWithRepeat).toHaveBeenCalledTimes(2); // pulse + orbit

      mockCancelAnimation.mockClear();
      activeView.unmount();
      expect(mockCancelAnimation).toHaveBeenCalled();

      // Reduced motion keeps the visual aura rendered cleanly with zero infinite loops
      mockWithRepeat.mockClear();
      mockReducedMotion = true;
      const reducedView = render(<FighterBuildAura theme={theme} size={50} />);
      expect(reducedView.getByTestId('fighter-build-aura')).toBeTruthy();
      expect(mockWithRepeat).not.toHaveBeenCalled();
      reducedView.unmount();
    });

    it('keeps reduced-motion reaction bursts mounted through ACCESSIBLE.fadeMs exit fade (zero POP-OUT)', () => {
      jest.useFakeTimers();
      const personality = getFighterPersonality('Panda');
      const { getByTestId, queryByTestId, rerender } = render(
        <FighterEffectsOverlay
          activeReaction="throw"
          reactionId={1}
          mood="idle"
          personality={personality}
          size={80}
          animate={false}
        />
      );
      expect(getByTestId('fighter-fx-throw')).toBeTruthy();

      // Clear activeReaction: stays mounted while fading out via ACCESSIBLE.fadeMs, then unmounts cleanly
      mockWithTiming.mockClear();
      rerender(
        <FighterEffectsOverlay
          activeReaction={null}
          reactionId={1}
          mood="idle"
          personality={personality}
          size={80}
          animate={false}
        />
      );
      expect(queryByTestId('fighter-fx-throw')).toBeTruthy();
      expect(
        mockWithTiming.mock.calls.some(
          ([to, cfg]) =>
            to === 0 &&
            typeof cfg === 'object' &&
            cfg !== null &&
            (cfg as { duration?: number }).duration === ACCESSIBLE.fadeMs
        )
      ).toBe(true);

      act(() => {
        jest.advanceTimersByTime(ACCESSIBLE.fadeMs + HIT.snapMs + 16);
      });
      expect(queryByTestId('fighter-fx-throw')).toBeNull();
    });
  });

  describe('5. MainMenu Mascot Tap Crossfade', () => {
    it('(g) crossfades MainMenu mascot tap over SPRITE_TX.swapBlendMs without a blank white flash and unmounts outgoing layer cleanly', () => {
      jest.useFakeTimers();
      const menu = render(
        <MainMenu
          onSelectAdventure={jest.fn()}
          onSelectFreeplay={jest.fn()}
          onSelectOptions={jest.fn()}
        />
      );

      expect(menu.getByTestId('main-menu-mascot')).toBeTruthy();
      expect(menu.queryByTestId('main-menu-mascot-outgoing')).toBeNull();

      mockWithTiming.mockClear();
      mockFrameCallbackCalls = [];
      fireEvent.press(menu.getByTestId('main-menu-mascot-tap'));

      // Both outgoing previous mascot and incoming mascot are mounted during the 112ms dual-layer crossfade
      expect(menu.getByTestId('main-menu-mascot-outgoing')).toBeTruthy();
      expect(menu.getByTestId('main-menu-mascot-prev')).toBeTruthy();
      expect(menu.getByTestId('main-menu-mascot')).toBeTruthy();
      // Outgoing mascot is static lightweight (`animate={false}`), adding ZERO extra active frame loops
      expect(mockFrameCallbackCalls.filter(Boolean).length).toBeLessThanOrEqual(1);
      expect(
        mockWithTiming.mock.calls.some(
          ([to, cfg]) => to === 1 && (cfg as { duration?: number } | undefined)?.duration === SPRITE_TX.swapBlendMs
        )
      ).toBe(true);

      // Outgoing layer unmounts cleanly once the swap crossfade finishes
      act(() => {
        jest.advanceTimersByTime(SPRITE_TX.swapBlendMs + 20);
      });
      expect(menu.queryByTestId('main-menu-mascot-outgoing')).toBeNull();
      menu.unmount();

      // Reduced motion crossfades calmly over ACCESSIBLE.fadeMs before unmounting
      mockReducedMotion = true;
      mockWithTiming.mockClear();
      const rmMenu = render(
        <MainMenu
          onSelectAdventure={jest.fn()}
          onSelectFreeplay={jest.fn()}
          onSelectOptions={jest.fn()}
        />
      );
      fireEvent.press(rmMenu.getByTestId('main-menu-mascot-tap'));
      expect(rmMenu.getByTestId('main-menu-mascot-outgoing')).toBeTruthy();
      expect(
        mockWithTiming.mock.calls.some(
          ([to, cfg]) => to === 1 && (cfg as { duration?: number } | undefined)?.duration === ACCESSIBLE.fadeMs
        )
      ).toBe(true);
      act(() => {
        jest.advanceTimersByTime(ACCESSIBLE.fadeMs + 20);
      });
      expect(rmMenu.queryByTestId('main-menu-mascot-outgoing')).toBeNull();
      rmMenu.unmount();
    });
  });
});
