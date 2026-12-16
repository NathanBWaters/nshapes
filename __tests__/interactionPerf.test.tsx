/**
 * Automated Interaction & Render-Budget Performance Guardrails
 * (`__tests__/interactionPerf.test.tsx`, wired into `npm run test:perf` & `verify:guardrails`).
 *
 * Prevents key iPhone 14 interaction regressions:
 *  1. `DopamineCardDestruction` renders ZERO full `<Card>` mounts (uses zero-hook `StaticCardFace`).
 *  2. `computeLiveGuidance` skips O(N²) `allSets()` on non-tutorial levels (`2-1`) when guidance cannot show.
 *  3. `EnemyAvatar lightweight animate={false}` & `FighterAvatar lightweight animate={false}` allocate
 *     ZERO Reanimated shared values, animated styles, and frame callbacks.
 *  4. `unlockAudio()` / `chip.ensure()` constructs ZERO synchronous `ConvolverNode` or `AnalyserNode`
 *     instances and short-circuits repeated taps once the context is running.
 *  5. `useReducedMotion` attaches at most ONE OS listener regardless of mounted consumer count.
 *  6. `PaperTextureLayer` never emits WebKit-slow `mixBlendMode: 'multiply'` on Web.
 */
import React from 'react';
import { AccessibilityInfo, Platform, StyleSheet, Text, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { computeLiveGuidance } from '@/adventure/coach';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createSaveBefore } from '@/adventure/progress';
import { DopamineCardDestruction } from '@/adventure/fx/dopamineMax/DopamineCardDestruction';
import type { CardDestructionStyle } from '@/adventure/fx/dopamineMax/destructionStyles';
import type { Rect } from '@/adventure/fx/types';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { PaperTextureLayer } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Card as CardModel } from '@/types';
import * as setLogic from '@/adventure/engine/sets';

const mockSharedValueCalls: unknown[] = [];
const mockAnimatedStyleCalls: unknown[] = [];
const mockFrameCallbackCalls: boolean[] = [];
let mockFullCardMountCount = 0;
let mockStaticCardFaceMountCount = 0;

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated/mock');
  return {
    ...actual,
    useSharedValue: (init: unknown) => {
      mockSharedValueCalls.push(init);
      return actual.useSharedValue(init);
    },
    useAnimatedStyle: (fn: () => unknown) => {
      mockAnimatedStyleCalls.push(fn);
      return actual.useAnimatedStyle(fn);
    },
    useAnimatedProps: (fn: () => unknown) => fn(),
  };
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: (_cb: unknown, active: boolean) => {
    mockFrameCallbackCalls.push(Boolean(active));
    return { setActive: jest.fn() };
  },
}));

jest.mock('@/components/Card', () => {
  const R = require('react');
  const actual = jest.requireActual('@/components/Card');
  const ActualCard = actual.default;
  const ActualStaticCardFace = actual.StaticCardFace;
  return {
    ...actual,
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      mockFullCardMountCount += 1;
      return R.createElement(ActualCard, props);
    },
    StaticCardFace: (props: Record<string, unknown>) => {
      mockStaticCardFaceMountCount += 1;
      return R.createElement(ActualStaticCardFace, props);
    },
  };
});

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconSimpleText());

const SAMPLE_CARD: CardModel = {
  id: 'perf-card-1',
  shape: 'diamond',
  color: 'red',
  number: 2,
  shading: 'solid',
  background: 'white',
  selected: false,
};

const SAMPLE_RECT: Rect = { x: 24, y: 120, w: 96, h: 124 };

describe('Interaction & Render-Budget Perf Guardrails', () => {
  beforeEach(() => {
    mockSharedValueCalls.length = 0;
    mockAnimatedStyleCalls.length = 0;
    mockFrameCallbackCalls.length = 0;
    mockFullCardMountCount = 0;
    mockStaticCardFaceMountCount = 0;
  });

  it('mounts 0 full <Card> instances during DopamineCardDestruction across shatter, slice, band, and single modes', () => {
    const multiPieceStyles: readonly CardDestructionStyle[] = [
      'shatter-blast',
      'frost-shatter',
      'slice-diagonal',
      'prism-vaporise',
    ];

    for (const styleKind of multiPieceStyles) {
      mockFullCardMountCount = 0;
      mockStaticCardFaceMountCount = 0;
      const view = render(
        <DopamineCardDestruction
          card={SAMPLE_CARD}
          rect={SAMPLE_RECT}
          styleKind={styleKind}
          primaryColor="#F97316"
          secondaryColor="#FDE047"
          coreColor="#FFFFFF"
          ms={340}
          broken
        />
      );
      expect(mockFullCardMountCount).toBe(0);
      // Multi-piece break styles render zero-SVG lightweight fragments instead of cloning 2-4 <StaticCardFace> SVGs
      expect(mockStaticCardFaceMountCount).toBe(0);
      expect(view.getAllByTestId('card-diamond-red-2-solid').length).toBeGreaterThanOrEqual(2);
      view.unmount();
    }

    // Intact pre-break card still renders 1 lightweight <StaticCardFace> and 0 full <Card>
    mockFullCardMountCount = 0;
    mockStaticCardFaceMountCount = 0;
    const singleView = render(
      <DopamineCardDestruction
        card={SAMPLE_CARD}
        rect={SAMPLE_RECT}
        styleKind="shatter-blast"
        primaryColor="#F97316"
        secondaryColor="#FDE047"
        coreColor="#FFFFFF"
        ms={340}
        broken={false}
      />
    );
    expect(mockFullCardMountCount).toBe(0);
    expect(mockStaticCardFaceMountCount).toBe(1);
    singleView.unmount();
  });

  it('skips O(N²) allSets() in computeLiveGuidance on non-tutorial level 2-1 ticks & taps', () => {
    const lvl21 = getLevel('2-1');
    const save21 = createSaveBefore('2-1');
    const run21 = createRun(lvl21, save21, { seed: 201 });
    // After the opening match on a World 2 level, guidance cannot display during normal play
    const activeRun = {
      ...run21,
      matches: 1,
      elapsedMs: 4_000,
      lastMatchAtMs: 2_500,
    };

    const allSetsSpy = jest.spyOn(setLogic, 'allSets');
    allSetsSpy.mockClear();

    const g0 = computeLiveGuidance(activeRun, { seenIntro: true, selectedCount: 0, selectedCards: [] });
    const g1 = computeLiveGuidance(activeRun, {
      seenIntro: true,
      selectedCount: 1,
      selectedCards: [activeRun.board[0]],
    });
    const g2 = computeLiveGuidance(activeRun, {
      seenIntro: true,
      selectedCount: 2,
      selectedCards: [activeRun.board[0], activeRun.board[1]],
    });

    expect(g0).toBeNull();
    expect(g1).toBeNull();
    expect(g2).toBeNull();
    expect(allSetsSpy).toHaveBeenCalledTimes(0);

    allSetsSpy.mockRestore();
  });

  it('allocates 0 Reanimated shared values, animated styles, and frame callbacks for static lightweight EnemyAvatar & FighterAvatar', () => {
    const enemyView = render(
      <EnemyAvatar
        enemy="Ancient Dragon"
        size={48}
        lightweight
        animate={false}
        testID="perf-static-enemy"
      />
    );
    expect(enemyView.getByTestId('perf-static-enemy')).toBeTruthy();
    expect(mockSharedValueCalls.length).toBe(0);
    expect(mockAnimatedStyleCalls.length).toBe(0);
    expect(mockFrameCallbackCalls.length).toBe(0);
    enemyView.unmount();

    const fighterView = render(
      <FighterAvatar
        character="Corgi"
        size={48}
        lightweight
        animate={false}
        testID="perf-static-fighter"
      />
    );
    expect(fighterView.getByTestId('perf-static-fighter')).toBeTruthy();
    expect(mockSharedValueCalls.length).toBe(0);
    expect(mockAnimatedStyleCalls.length).toBe(0);
    expect(mockFrameCallbackCalls.length).toBe(0);
    fighterView.unmount();
  });

  it('creates 0 sync ConvolverNode / AnalyserNode on unlockAudio()/chip.ensure() and short-circuits repeated taps', () => {
    const g = globalThis as Record<string, unknown>;
    const origWin = g.window;
    const createdConvolvers: unknown[] = [];
    const createdAnalysers: unknown[] = [];
    let bufferSourceCalls = 0;

    const connectChain = <T,>(dest: T): T => dest;
    const makeGain = () => ({
      gain: {
        value: 1,
        setValueAtTime: jest.fn(),
        setTargetAtTime: jest.fn(),
        linearRampToValueAtTime: jest.fn(),
        exponentialRampToValueAtTime: jest.fn(),
        cancelScheduledValues: jest.fn(),
      },
      connect: jest.fn(connectChain),
      disconnect: jest.fn(),
    });
    const makeFilter = () => ({
      type: 'lowpass',
      frequency: { value: 1000, setValueAtTime: jest.fn(), setTargetAtTime: jest.fn() },
      Q: { value: 1 },
      gain: { value: 0 },
      connect: jest.fn(connectChain),
      disconnect: jest.fn(),
    });

    const mockCtx = {
      state: 'running',
      sampleRate: 48000,
      currentTime: 0,
      destination: {},
      resume: jest.fn(() => Promise.resolve()),
      suspend: jest.fn(() => Promise.resolve()),
      createGain: jest.fn(makeGain),
      createBiquadFilter: jest.fn(makeFilter),
      createDynamicsCompressor: jest.fn(() => ({
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 1 },
        attack: { value: 0 },
        release: { value: 0 },
        connect: jest.fn(connectChain),
        disconnect: jest.fn(),
      })),
      createWaveShaper: jest.fn(() => ({
        curve: null,
        oversample: 'none',
        connect: jest.fn(connectChain),
        disconnect: jest.fn(),
      })),
      createDelay: jest.fn(() => ({
        delayTime: { value: 0 },
        connect: jest.fn(connectChain),
        disconnect: jest.fn(),
      })),
      createBuffer: jest.fn((ch: number, len: number, sr: number) => ({
        numberOfChannels: ch,
        length: len,
        sampleRate: sr,
        getChannelData: () => new Float32Array(len),
      })),
      createBufferSource: jest.fn(() => {
        bufferSourceCalls += 1;
        return {
          buffer: null,
          connect: jest.fn(connectChain),
          start: jest.fn(),
          stop: jest.fn(),
          disconnect: jest.fn(),
        };
      }),
      createConvolver: jest.fn(() => {
        const c = { buffer: null, connect: jest.fn(connectChain), disconnect: jest.fn() };
        createdConvolvers.push(c);
        return c;
      }),
      createAnalyser: jest.fn(() => {
        const a = {
          fftSize: 2048,
          smoothingTimeConstant: 0.8,
          getFloatTimeDomainData: jest.fn(),
          connect: jest.fn(connectChain),
          disconnect: jest.fn(),
        };
        createdAnalysers.push(a);
        return a;
      }),
      createPeriodicWave: jest.fn(() => ({})),
      addEventListener: jest.fn(),
    };

    const MockAudioContext = jest.fn(() => mockCtx);
    g.window = {
      ...(typeof origWin === 'object' && origWin ? (origWin as object) : {}),
      AudioContext: MockAudioContext,
    };

    try {
      jest.isolateModules(() => {
        const rn = require('react-native');
        const isoOrigOS = rn.Platform.OS;
        Object.defineProperty(rn.Platform, 'OS', { value: 'web', configurable: true });
        try {
          const { unlockAudio } = require('@/audio');
          const { chip } = require('@/audio/chip');
          const ensureSpy = jest.spyOn(chip, 'ensure');

          // First tap creates dry Web Audio chain with ZERO synchronous ConvolverNode / AnalyserNode
          unlockAudio();
          expect(MockAudioContext).toHaveBeenCalledTimes(1);
          expect(createdConvolvers.length).toBe(0);
          expect(createdAnalysers.length).toBe(0);
          expect(ensureSpy).toHaveBeenCalledTimes(1);
          const firstTapSources = bufferSourceCalls;

          // Subsequent taps while already unlocked & running short-circuit immediately
          unlockAudio();
          unlockAudio();
          unlockAudio();
          expect(ensureSpy).toHaveBeenCalledTimes(1);
          expect(bufferSourceCalls).toBe(firstTapSources);

          chip.suspend();
          ensureSpy.mockRestore();
        } finally {
          Object.defineProperty(rn.Platform, 'OS', { value: isoOrigOS, configurable: true });
        }
      });
    } finally {
      g.window = origWin;
    }
  });

  it('attaches at most 1 OS reduced-motion listener across 25 mounted consumers', () => {
    const addSpy = jest.spyOn(AccessibilityInfo, 'addEventListener');
    addSpy.mockClear();

    const Consumer: React.FC = () => {
      const reduced = useReducedMotion();
      return <Text>{reduced ? '1' : '0'}</Text>;
    };

    const view = render(
      <View>
        {Array.from({ length: 25 }).map((_, i) => (
          <Consumer key={i} />
        ))}
      </View>
    );

    expect(addSpy.mock.calls.length).toBeLessThanOrEqual(1);
    act(() => {
      view.unmount();
    });
    addSpy.mockRestore();
  });

  it('avoids mixBlendMode: "multiply" on Web in PaperTextureLayer by using pre-baked alpha grain', () => {
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const creamView = render(
        <PaperTextureLayer tone="cream" blendMode="multiply" testID="web-grain-cream" />
      );
      const creamNode = creamView.getByTestId('web-grain-cream', { includeHiddenElements: true });
      const creamStyle = StyleSheet.flatten(creamNode.props.style) as Record<string, unknown>;
      expect(creamStyle.mixBlendMode).toBeUndefined();
      creamView.unmount();

      const kraftView = render(
        <PaperTextureLayer tone="kraft" blendMode="multiply" testID="web-grain-kraft" />
      );
      const kraftNode = kraftView.getByTestId('web-grain-kraft', { includeHiddenElements: true });
      const kraftStyle = StyleSheet.flatten(kraftNode.props.style) as Record<string, unknown>;
      expect(kraftStyle.mixBlendMode).toBeUndefined();
      kraftView.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    }
  });
});
