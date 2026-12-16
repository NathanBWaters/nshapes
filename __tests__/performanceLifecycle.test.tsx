import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import AdventureMap from '@/adventure/components/AdventureMap';
import AdventureRun from '@/adventure/components/AdventureRun';
import { getLevel } from '@/adventure/data/levels';
import { createRun, runReducer } from '@/adventure/engine/run';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import Card from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { useAppActive } from '@/hooks/useAppActive';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import type { Card as CardType } from '@/types';
import { __setAppActiveForTests, getIsAppActive } from '@/utils/appLifecycle';
import { DEFAULT_PLAYER_STATS } from '@/utils/gameDefinitions';
import * as perfWatchdog from '@/utils/perfWatchdog';
import {
  MAX_CONCURRENT_FRAME_LOOPS,
  getPerfSnapshot,
  installPerfWatchdog,
  registerFrameLoop,
  resetPerfViolations,
} from '@/utils/perfWatchdog';

const mockUseFrameCallback = jest.fn();
const mockSetActive = jest.fn();
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    useFrameCallback: (...args: unknown[]) => {
      mockUseFrameCallback(...args);
      if (typeof actual.useFrameCallback === 'function') {
        const handle = actual.useFrameCallback(...args);
        if (handle && typeof handle.setActive === 'function') {
          const origSetActive = handle.setActive;
          return {
            ...handle,
            setActive: (next: boolean) => {
              mockSetActive(next);
              return origSetActive(next);
            },
          };
        }
        return handle;
      }
      return { setActive: mockSetActive, callbackId: 0, isActive: Boolean(args[1] ?? true) };
    },
  };
});

const mockUseBurnTimer = jest.fn();
jest.mock('@/hooks/useBurnTimer', () => {
  const actual = jest.requireActual('@/hooks/useBurnTimer');
  return {
    __esModule: true,
    ...actual,
    useBurnTimer: (...args: unknown[]) => {
      mockUseBurnTimer(...args);
      return actual.useBurnTimer(...args);
    },
  };
});

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const makeParam = () => ({
  value: 0,
  setValueAtTime: jest.fn(),
  linearRampToValueAtTime: jest.fn(),
  exponentialRampToValueAtTime: jest.fn(),
  setTargetAtTime: jest.fn(),
  cancelScheduledValues: jest.fn(),
});

const makeNode = () => ({
  connect: jest.fn((dest: unknown) => dest),
});

function createMockAudioContext() {
  const ctx: Record<string, any> = {
    sampleRate: 22050,
    currentTime: 0,
    state: 'running',
    destination: { channelCount: 2, ...makeNode() },
    createGain: jest.fn(() => ({ gain: makeParam(), ...makeNode() })),
    createDynamicsCompressor: jest.fn(() => ({
      threshold: makeParam(),
      knee: makeParam(),
      ratio: makeParam(),
      attack: makeParam(),
      release: makeParam(),
      ...makeNode(),
    })),
    createBiquadFilter: jest.fn(() => ({
      type: 'lowpass',
      frequency: makeParam(),
      Q: makeParam(),
      ...makeNode(),
    })),
    createConvolver: jest.fn(() => ({ buffer: null, ...makeNode() })),
    createDelay: jest.fn(() => ({ delayTime: makeParam(), ...makeNode() })),
    createStereoPanner: jest.fn(() => ({ pan: makeParam(), ...makeNode() })),
    createOscillator: jest.fn(() => ({
      type: 'sine',
      frequency: makeParam(),
      detune: makeParam(),
      setPeriodicWave: jest.fn(),
      start: jest.fn(),
      stop: jest.fn(),
      ...makeNode(),
    })),
    createBuffer: jest.fn((_channels: number, len: number) => ({
      getChannelData: jest.fn(() => new Float32Array(len)),
    })),
    createBufferSource: jest.fn(() => ({
      buffer: null,
      loop: false,
      start: jest.fn(),
      stop: jest.fn(),
      ...makeNode(),
    })),
    createPeriodicWave: jest.fn(() => ({})),
    suspend: jest.fn(async () => {
      ctx.state = 'suspended';
    }),
    resume: jest.fn(async () => {
      ctx.state = 'running';
    }),
  };
  return ctx;
}

const makeBoardCards = (): CardType[] => {
  const shapes: CardType['shape'][] = ['oval', 'squiggle', 'diamond'];
  const colors: CardType['color'][] = ['red', 'green', 'purple'];
  const shadings: CardType['shading'][] = ['solid', 'striped', 'open'];
  return Array.from({ length: 12 }, (_, idx) => ({
    id: `card-${idx}`,
    shape: shapes[idx % 3],
    color: colors[Math.floor(idx / 3) % 3],
    number: ((idx % 3) + 1) as CardType['number'],
    shading: shadings[(idx + Math.floor(idx / 3)) % 3],
    selected: false,
  }));
};

beforeEach(() => {
  mockUseFrameCallback.mockClear();
  mockSetActive.mockClear();
  mockUseBurnTimer.mockClear();
  resetPerfViolations();
});

afterEach(() => {
  __setAppActiveForTests(true);
  mockUseFrameCallback.mockClear();
  mockSetActive.mockClear();
  mockUseBurnTimer.mockClear();
  resetPerfViolations();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Performance, Battery, and Background Lifecycle', () => {
  describe('appLifecycle & useAppActive', () => {
    it('tracks __setAppActiveForTests and notifies useAppActive subscribers', () => {
      const { result } = renderHook(() => useAppActive());
      expect(result.current).toBe(true);
      expect(getIsAppActive()).toBe(true);

      act(() => {
        __setAppActiveForTests(false);
      });
      expect(result.current).toBe(false);
      expect(getIsAppActive()).toBe(false);

      act(() => {
        __setAppActiveForTests(true);
      });
      expect(result.current).toBe(true);
    });

    it('responds to Web visibilitychange, pagehide, and pageshow events', () => {
      const origOs = Platform.OS;
      const origWindow = Object.getOwnPropertyDescriptor(global, 'window');
      const origDocument = Object.getOwnPropertyDescriptor(global, 'document');
      const docListeners: Record<string, (() => void)[]> = {};
      const winListeners: Record<string, (() => void)[]> = {};

      const mockDocument = {
        visibilityState: 'visible',
        addEventListener: jest.fn((evt: string, fn: () => void) => {
          docListeners[evt] = docListeners[evt] ?? [];
          docListeners[evt].push(fn);
        }),
      };
      const mockWindow = {
        addEventListener: jest.fn((evt: string, fn: () => void) => {
          winListeners[evt] = winListeners[evt] ?? [];
          winListeners[evt].push(fn);
        }),
      };

      try {
        Platform.OS = 'web';
        Object.defineProperty(global, 'document', { value: mockDocument, configurable: true, writable: true });
        Object.defineProperty(global, 'window', { value: mockWindow, configurable: true, writable: true });

        let lifecycleMod!: typeof import('@/utils/appLifecycle');
        jest.isolateModules(() => {
          lifecycleMod = require('@/utils/appLifecycle');
        });

        expect(lifecycleMod.getIsAppActive()).toBe(true);

        mockDocument.visibilityState = 'hidden';
        docListeners.visibilitychange.forEach(fn => fn());
        expect(lifecycleMod.getIsAppActive()).toBe(false);

        mockDocument.visibilityState = 'visible';
        winListeners.pageshow.forEach(fn => fn());
        expect(lifecycleMod.getIsAppActive()).toBe(true);

        winListeners.pagehide.forEach(fn => fn());
        expect(lifecycleMod.getIsAppActive()).toBe(false);

        docListeners.resume.forEach(fn => fn());
        expect(lifecycleMod.getIsAppActive()).toBe(true);

        docListeners.freeze.forEach(fn => fn());
        expect(lifecycleMod.getIsAppActive()).toBe(false);
      } finally {
        Platform.OS = origOs;
        if (origWindow) Object.defineProperty(global, 'window', origWindow);
        else delete (global as Record<string, unknown>).window;
        if (origDocument) Object.defineProperty(global, 'document', origDocument);
        else delete (global as Record<string, unknown>).document;
      }
    });
  });

  describe('Web Audio background silence & resume', () => {
    it('suspends AudioContext and prevents the 1-note-per-3s background leak, then resumes in foreground', async () => {
      jest.useFakeTimers();
      const origOs = Platform.OS;
      const origWindow = Object.getOwnPropertyDescriptor(global, 'window');
      const origDocument = Object.getOwnPropertyDescriptor(global, 'document');
      const origNav = Object.getOwnPropertyDescriptor(global, 'navigator');

      const mockCtx = createMockAudioContext();
      const MockAudioCtor = jest.fn(() => mockCtx);
      const mockNav = { audioSession: { type: 'ambient' } };
      const mockDocument = {
        visibilityState: 'visible',
        addEventListener: jest.fn(),
      };
      const mockWindow = {
        AudioContext: MockAudioCtor,
        addEventListener: jest.fn(),
      };

      let lifecycleMod!: typeof import('@/utils/appLifecycle');
      let audioMod!: typeof import('@/audio');
      let chipMod!: typeof import('@/audio/chip');

      try {
        Platform.OS = 'web';
        Object.defineProperty(global, 'document', { value: mockDocument, configurable: true, writable: true });
        Object.defineProperty(global, 'window', { value: mockWindow, configurable: true, writable: true });
        Object.defineProperty(global, 'navigator', { value: mockNav, configurable: true, writable: true });

        jest.isolateModules(() => {
          lifecycleMod = require('@/utils/appLifecycle');
          chipMod = require('@/audio/chip');
          audioMod = require('@/audio');
        });

        lifecycleMod.__setAppActiveForTests(true);
        audioMod.setMusicEnabled(true);
        audioMod.setSfxEnabled(true);
        audioMod.unlockAudio();
        audioMod.music.play('map');

        // Advance time in foreground so the sequencer emits notes
        for (let i = 0; i < 6; i++) {
          mockCtx.currentTime += 0.05;
          jest.advanceTimersByTime(50);
        }
        const voicesWhileActive = chipMod.chip.voiceCount;
        expect(voicesWhileActive).toBeGreaterThan(0);
        // iOS Web audioSession matches native iOS `ambient` so physical silent switch is respected
        expect(mockNav.audioSession.type).toBe('ambient');

        // Background transition: band must halt, context must suspend, audioSession yields
        lifecycleMod.__setAppActiveForTests(false);
        expect(mockCtx.suspend).toHaveBeenCalledTimes(1);
        expect(mockCtx.state).toBe('suspended');
        expect(mockNav.audioSession.type).toBe('ambient');

        // Simulate 15s of background iOS timer wakeups (~every 3s)
        for (let i = 0; i < 5; i++) {
          mockCtx.currentTime += 3;
          jest.advanceTimersByTime(3000);
        }
        audioMod.sfx('click');
        expect(chipMod.chip.voiceCount).toBe(voicesWhileActive);

        // Foreground return: context resumes and band picks back up
        mockCtx.resume.mockClear();
        lifecycleMod.__setAppActiveForTests(true);
        await Promise.resolve();
        await Promise.resolve();
        expect(mockCtx.resume).toHaveBeenCalledTimes(1);
        expect(mockCtx.state).toBe('running');

        for (let i = 0; i < 6; i++) {
          mockCtx.currentTime += 0.05;
          jest.advanceTimersByTime(50);
        }
        expect(chipMod.chip.voiceCount).toBeGreaterThan(voicesWhileActive);

        // Muting both music and sfx suspends the live AudioContext so DSP nodes idle cleanly
        mockCtx.suspend.mockClear();
        audioMod.setMusicEnabled(false);
        audioMod.setSfxEnabled(false);
        expect(mockCtx.suspend).toHaveBeenCalledTimes(1);
        expect(mockNav.audioSession.type).toBe('ambient');
      } finally {
        audioMod?.music.stop();
        Platform.OS = origOs;
        if (origWindow) Object.defineProperty(global, 'window', origWindow);
        else delete (global as Record<string, unknown>).window;
        if (origDocument) Object.defineProperty(global, 'document', origDocument);
        else delete (global as Record<string, unknown>).document;
        if (origNav) Object.defineProperty(global, 'navigator', origNav);
        else delete (global as Record<string, unknown>).navigator;
      }
    });
  });

  describe('AdventureRun background auto-pause', () => {
    it('auto-pauses timed fights and stops the tick clock when backgrounded', () => {
      jest.useFakeTimers();
      const maxed = createMaxedSave();
      const save = {
        ...createNewSave(),
        seenMechanics: maxed.seenMechanics,
        seenCoachMarks: maxed.seenCoachMarks,
      };
      const level = getLevel('2-3'); // 60s timed fight

      const { getByTestId, getByText, queryByText } = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <AdventureRun
            level={level}
            save={save}
            seed={42}
            effects={false}
            onFinish={jest.fn()}
            onQuit={jest.fn()}
            onRestart={jest.fn()}
            onCoachMarkSeen={jest.fn()}
          />
        </SafeAreaProvider>
      );

      expect(queryByText('PAUSED')).toBeNull();
      const initialClock = getByTestId('run-clock').props.accessibilityLabel;
      expect(initialClock).toMatch(/^\d+ seconds left$/);

      act(() => {
        jest.advanceTimersByTime(2000);
      });
      const afterTwoSecClock = getByTestId('run-clock').props.accessibilityLabel;
      expect(afterTwoSecClock).not.toBe(initialClock);

      act(() => {
        __setAppActiveForTests(false);
      });
      expect(getByText('PAUSED')).toBeTruthy();

      act(() => {
        jest.advanceTimersByTime(10000);
      });
      // Clock must not advance while backgrounded/paused
      expect(getByTestId('run-clock').props.accessibilityLabel).toBe(afterTwoSecClock);
    }, 30_000);
  });

  describe('Creature & Avatar animation gating', () => {
    it('disables useFrameCallback in lightweight mode and when app is backgrounded', () => {
      const bunny = { name: 'Dozy Bunny', icon: 'delapouite/rabbit', tier: 1 } as const;
      render(<EnemyAvatar enemy={bunny} lightweight />);
      // Lightweight fast path skips useCreatureMotion entirely (0 frame callbacks registered!)
      expect(mockUseFrameCallback).not.toHaveBeenCalled();

      mockUseFrameCallback.mockClear();
      render(<EnemyAvatar enemy={bunny} />);
      expect(mockUseFrameCallback.mock.calls.some(call => call[1] === true)).toBe(true);

      mockUseFrameCallback.mockClear();
      act(() => {
        __setAppActiveForTests(false);
      });
      expect(mockUseFrameCallback).toHaveBeenCalled();
      expect(mockUseFrameCallback.mock.calls.every(call => call[1] === false)).toBe(true);

      mockUseFrameCallback.mockClear();
      act(() => {
        __setAppActiveForTests(true);
      });
      render(<FighterAvatar character="Orange Tabby" />);
      expect(mockUseFrameCallback.mock.calls.some(call => call[1] === true)).toBe(true);

      mockUseFrameCallback.mockClear();
      act(() => {
        __setAppActiveForTests(false);
      });
      expect(mockUseFrameCallback).toHaveBeenCalled();
      expect(mockUseFrameCallback.mock.calls.every(call => call[1] === false)).toBe(true);
    });

    it('synchronizes frameCallback.setActive(false/true) when appActive or isActive toggles', () => {
      const cb = () => {
        'worklet';
      };
      const { rerender } = renderHook(
        ({ active }: { active: boolean }) => useGuardedFrameCallback(cb, active, 'test-sync'),
        { initialProps: { active: true } }
      );
      expect(mockSetActive).toHaveBeenLastCalledWith(true);

      mockSetActive.mockClear();
      act(() => {
        __setAppActiveForTests(false);
      });
      expect(mockSetActive).toHaveBeenLastCalledWith(false);

      mockSetActive.mockClear();
      act(() => {
        __setAppActiveForTests(true);
      });
      expect(mockSetActive).toHaveBeenLastCalledWith(true);

      mockSetActive.mockClear();
      rerender({ active: false });
      expect(mockSetActive).toHaveBeenLastCalledWith(false);
    });

    it('uses zero-RAF interval pacing on Web for targetFps <= 30 and hands off to rAF at 60fps', () => {
      jest.useFakeTimers();
      const origOs = Platform.OS;
      const ticks: number[] = [];
      const cb = (fi: { timeSincePreviousFrame: number | null }) => {
        'worklet';
        if (fi.timeSincePreviousFrame !== null) ticks.push(fi.timeSincePreviousFrame);
      };

      try {
        Platform.OS = 'web';
        const { rerender, unmount } = renderHook(
          ({ active, fps }: { active: boolean; fps?: number }) =>
            useGuardedFrameCallback(cb, active, 'web-paced', fps),
          { initialProps: { active: true, fps: 12 } }
        );

        // At 12fps on Web, rAF loop stays inactive while watchdog tracks the logical loop
        expect(mockSetActive).toHaveBeenLastCalledWith(false);
        expect(perfWatchdog.getPerfSnapshot().activeFrameLoops).toBe(1);

        act(() => {
          jest.advanceTimersByTime(500);
        });
        expect(ticks.length).toBeGreaterThanOrEqual(5);
        expect(ticks.length).toBeLessThanOrEqual(7);

        // Boosting to 60fps clears the Web interval and hands back to Reanimated rAF
        const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
        mockSetActive.mockClear();
        rerender({ active: true, fps: 60 });
        expect(mockSetActive).toHaveBeenLastCalledWith(true);
        expect(clearIntervalSpy).toHaveBeenCalled();

        // Dropping back to 12fps disables rAF and resumes interval pacing; backgrounding halts both
        mockSetActive.mockClear();
        clearIntervalSpy.mockClear();
        rerender({ active: true, fps: 12 });
        expect(mockSetActive).toHaveBeenLastCalledWith(false);

        act(() => {
          __setAppActiveForTests(false);
        });
        expect(clearIntervalSpy).toHaveBeenCalled();
        expect(perfWatchdog.getPerfSnapshot().activeFrameLoops).toBe(0);
        const countAtBg = ticks.length;
        act(() => {
          jest.advanceTimersByTime(500);
        });
        expect(ticks.length).toBe(countAtBg);

        unmount();
      } finally {
        Platform.OS = origOs;
      }
    });
  });

  describe('GameBoard one-shot idle timer & Card memoization', () => {
    it('fires onBoardIdleChange once at 25000ms without polling and respects isPaused & disableSleepyIdle', () => {
      jest.useFakeTimers();
      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      const cards = makeBoardCards();
      const onIdle = jest.fn();

      setIntervalSpy.mockClear();
      render(
        <GameBoard
          cards={cards}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn={true}
          onBoardIdleChange={onIdle}
        />
      );

      // Zero 1Hz idle polling intervals registered by GameBoard
      expect(setIntervalSpy.mock.calls.some(call => call[1] === 1000)).toBe(false);
      expect(onIdle).toHaveBeenLastCalledWith(false);

      act(() => {
        jest.advanceTimersByTime(24900);
      });
      expect(onIdle).not.toHaveBeenCalledWith(true);

      act(() => {
        jest.advanceTimersByTime(150);
      });
      expect(onIdle).toHaveBeenCalledWith(true);
      const callsAtIdle = onIdle.mock.calls.length;

      act(() => {
        jest.advanceTimersByTime(10000);
      });
      expect(onIdle.mock.calls.length).toBe(callsAtIdle);

      const pausedIdle = jest.fn();
      render(
        <GameBoard
          cards={cards}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn={true}
          isPaused={true}
          onBoardIdleChange={pausedIdle}
        />
      );
      act(() => {
        jest.advanceTimersByTime(30000);
      });
      expect(pausedIdle).not.toHaveBeenCalledWith(true);

      const disabledIdle = jest.fn();
      render(
        <GameBoard
          cards={cards}
          onMatch={jest.fn()}
          onInvalidSelection={jest.fn()}
          playerStats={DEFAULT_PLAYER_STATS}
          isPlayerTurn={true}
          disableSleepyIdle={true}
          onBoardIdleChange={disabledIdle}
        />
      );
      act(() => {
        jest.advanceTimersByTime(30000);
      });
      expect(disabledIdle).not.toHaveBeenCalledWith(true);
    });

    it('skips Card re-render on shallow-equal cloned card props and skips useBurnTimer when not on fire', () => {
      const card = makeBoardCards()[0];
      const onClick = jest.fn();
      const renderSpy = jest.spyOn(perfWatchdog, 'recordComponentRender');
      const cardRenderCount = () => renderSpy.mock.calls.filter(c => c[0] === 'Card').length;

      try {
        const { rerender } = render(<Card card={card} onClick={onClick} />);
        expect(cardRenderCount()).toBe(1);
        expect(mockUseBurnTimer).toHaveBeenCalledTimes(0);

        rerender(<Card card={{ ...card }} onClick={onClick} />);
        expect(cardRenderCount()).toBe(1);

        rerender(<Card card={{ ...card, selected: true }} onClick={onClick} />);
        expect(cardRenderCount()).toBe(2);
        expect(mockUseBurnTimer).toHaveBeenCalledTimes(0);
      } finally {
        renderSpy.mockRestore();
      }
    });
  });

  describe('Render isolation & reducer structural-sharing budgets', () => {
    it('keeps GameBoard and all 12 Cards at 0 re-renders while adaptive calm-timed clock ticks at ~1Hz', () => {
      jest.useFakeTimers();
      const maxed = createMaxedSave();
      const save = {
        ...createNewSave(),
        seenMechanics: maxed.seenMechanics,
        seenCoachMarks: maxed.seenCoachMarks,
      };
      const level = getLevel('2-3');

      let commits = 0;
      const onQuit = jest.fn();
      const onFinish = jest.fn();
      const onRestart = jest.fn();
      const onCoachMarkSeen = jest.fn();
      const renderSpy = jest.spyOn(perfWatchdog, 'recordComponentRender');

      try {
        const { getByTestId } = render(
          <SafeAreaProvider initialMetrics={SAFE_METRICS}>
            <React.Profiler id="AdventureRun" onRender={() => { commits += 1; }}>
              <AdventureRun
                level={level}
                save={save}
                seed={42}
                effects={false}
                onFinish={onFinish}
                onQuit={onQuit}
                onRestart={onRestart}
                onCoachMarkSeen={onCoachMarkSeen}
              />
            </React.Profiler>
          </SafeAreaProvider>
        );

        // Settle initial mount entrance/opening/taunt timers in real 250ms increments
        // (level 2-3 intro taunt ends at 900ms, opening ends at 1100ms, entrance clears < 2000ms).
        for (let i = 0; i < 8; i++) {
          act(() => {
            jest.advanceTimersByTime(250);
          });
        }

        const settledClock = getByTestId('run-clock').props.accessibilityLabel;
        commits = 0;
        renderSpy.mockClear();
        mockUseBurnTimer.mockClear();

        // Advance 5s in 250ms slices during calm timed play (t=2s..7s, before parry windup):
        // adaptive clock ticks at 1000ms (1Hz, ~5 commits) instead of legacy 250ms (20 commits),
        // while keeping GameBoard and all 12 Cards at 0 re-renders.
        for (let i = 0; i < 20; i++) {
          act(() => {
            jest.advanceTimersByTime(250);
          });
        }

        expect(commits).toBeGreaterThanOrEqual(4);
        expect(commits).toBeLessThanOrEqual(6);
        expect(getByTestId('run-clock').props.accessibilityLabel).not.toBe(settledClock);
        expect(renderSpy.mock.calls.filter(c => c[0] === 'Card')).toHaveLength(0);
        expect(mockUseBurnTimer).toHaveBeenCalledTimes(0);
      } finally {
        renderSpy.mockRestore();
      }
    });

    it('re-renders only the clicked Card (never all 12 Cards) when selecting a single card on GameBoard', () => {
      const cards = makeBoardCards();
      const renderSpy = jest.spyOn(perfWatchdog, 'recordComponentRender');
      try {
        const { getAllByTestId } = render(
          <GameBoard
            cards={cards}
            onMatch={jest.fn()}
            onInvalidSelection={jest.fn()}
            playerStats={DEFAULT_PLAYER_STATS}
            isPlayerTurn={true}
          />
        );

        renderSpy.mockClear();
        mockUseBurnTimer.mockClear();
        fireEvent.press(getAllByTestId('card-oval-red-1-solid')[0]);

        const cardRenders = renderSpy.mock.calls.filter(c => c[0] === 'Card').length;
        expect(cardRenders).toBeGreaterThanOrEqual(1);
        expect(cardRenders).toBeLessThanOrEqual(2);
        expect(mockUseBurnTimer).toHaveBeenCalledTimes(0);
      } finally {
        renderSpy.mockRestore();
      }
    });

    it('preserves strict === reference identity on board, connections, events, stats, weapons, attributes, and foe across 20 TICKs', () => {
      const initial = createRun(getLevel('2-3'), createNewSave(), { seed: 42 });
      let cur = initial;
      for (let i = 0; i < 20; i++) {
        cur = runReducer(cur, { type: 'TICK', ms: 250 });
      }

      expect(cur.elapsedMs).toBe(initial.elapsedMs + 5000);
      expect(cur.board).toBe(initial.board);
      expect(cur.connections).toBe(initial.connections);
      expect(cur.events).toBe(initial.events);
      expect(cur.stats).toBe(initial.stats);
      expect(cur.weapons).toBe(initial.weapons);
      expect(cur.attributes).toBe(initial.attributes);
      expect(cur.foe).toBe(initial.foe);
    });
  });

  describe('perfWatchdog frame-loop & background zero-work budgets', () => {
    it('caps 60-node AdventureMap concurrent frame loops at <= 6 when active and drops to 0 when inactive', () => {
      const maxed = createMaxedSave();
      const onSelectLevel = jest.fn();
      const onOpenCamp = jest.fn();
      const onOpenGuide = jest.fn();
      const onExit = jest.fn();

      const { rerender, unmount } = render(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <AdventureMap
            save={maxed}
            onSelectLevel={onSelectLevel}
            onOpenCamp={onOpenCamp}
            onOpenGuide={onOpenGuide}
            onExit={onExit}
            active={true}
          />
        </SafeAreaProvider>
      );

      const snap = getPerfSnapshot();
      expect(snap.activeFrameLoops).toBeGreaterThan(0);
      expect(snap.activeFrameLoops).toBeLessThanOrEqual(6);
      expect(snap.violations).toEqual([]);

      rerender(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <AdventureMap
            save={maxed}
            onSelectLevel={onSelectLevel}
            onOpenCamp={onOpenCamp}
            onOpenGuide={onOpenGuide}
            onExit={onExit}
            active={false}
          />
        </SafeAreaProvider>
      );

      expect(getPerfSnapshot().activeFrameLoops).toBe(0);

      unmount();
      expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    });

    it('drops all Free Play timer intervals and frame loops to 0 with zero watchdog violations when backgrounded', () => {
      jest.useFakeTimers();
      const stopWatchdog = installPerfWatchdog();
      const cards = makeBoardCards();
      const onSelectCard = jest.fn();

      const TimerHarness: React.FC = () => {
        useBurnTimer({ isOnFire: true, fireStartTime: 1000, isPaused: false });
        useAutoPlayer({
          isActive: true,
          isPaused: false,
          cards,
          activeAttributes: ['shape', 'color', 'number', 'shading'],
          matchedCardIds: [],
          onSelectCard,
        });
        return <FighterAvatar character="Orange Tabby" />;
      };

      try {
        render(<TimerHarness />);

        const fgSnap = getPerfSnapshot();
        expect(fgSnap.activeIntervals).toBeGreaterThanOrEqual(1);
        expect(fgSnap.activeFrameLoops).toBeGreaterThan(0);

        act(() => {
          __setAppActiveForTests(false);
        });
        act(() => {
          jest.advanceTimersByTime(15000);
        });

        const bgSnap = getPerfSnapshot();
        expect(bgSnap.activeFrameLoops).toBe(0);
        expect(bgSnap.activeIntervals).toBe(0);
        expect(bgSnap.violations).toEqual([]);
      } finally {
        stopWatchdog();
      }
    });

    it('flags excessive-frame-loops when concurrent frame loops exceed MAX_CONCURRENT_FRAME_LOOPS', () => {
      const cleanups: (() => void)[] = [];
      for (let i = 0; i < MAX_CONCURRENT_FRAME_LOOPS + 1; i++) {
        cleanups.push(registerFrameLoop(`test-leak-${i}`));
      }

      expect(getPerfSnapshot().violations.some(v => v.kind === 'excessive-frame-loops')).toBe(true);

      cleanups.forEach(fn => fn());
      expect(getPerfSnapshot().activeFrameLoops).toBe(0);
      resetPerfViolations();
    });
  });
});
