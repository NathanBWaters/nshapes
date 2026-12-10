import React from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { SkeletalRigRenderer } from '@/rig/SkeletalRigRenderer';
import { createBoolPref, createNumberPref, type StorageLike } from '@/utils/storageHelpers';

const mockSharedValueCalls: unknown[] = [];
const mockAnimatedStyleCalls: unknown[] = [];
const mockFrameCallbackCalls: boolean[] = [];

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

describe('Bundle, Audio, Nav & Fighter Rig Optimizations', () => {
  beforeEach(() => {
    mockSharedValueCalls.length = 0;
    mockAnimatedStyleCalls.length = 0;
    mockFrameCallbackCalls.length = 0;
  });

  describe('1. Zero-Hook Static Fighter Rig Fast Path', () => {
    it('allocates ZERO Reanimated shared values, animated styles, and frame loops for static lightweight FighterAvatar', () => {
      const view = render(
        <FighterAvatar
          character="Orange Tabby"
          size={64}
          lightweight
          animate={false}
          testID="static-lw-tabby"
        />
      );
      expect(view.getByTestId('static-lw-tabby')).toBeTruthy();
      // Preserves NB3 PaperStandee die-cut cutout & foot tab with zero Reanimated hooks
      expect(view.getByTestId('paper-standee-base')).toBeTruthy();
      expect(mockSharedValueCalls.length).toBe(0);
      expect(mockAnimatedStyleCalls.length).toBe(0);
      expect(mockFrameCallbackCalls.length).toBe(0);
      view.unmount();

      const silView = render(
        <FighterAvatar
          character="Orange Tabby"
          size={64}
          lightweight
          animate={false}
          silhouette
          testID="static-lw-tabby-sil"
        />
      );
      expect(silView.queryByTestId('paper-standee-base')).toBeNull();
      expect(mockSharedValueCalls.length).toBe(0);
      silView.unmount();
    });

    it('allocates ZERO Reanimated hooks for static SkeletalRigRenderer across species and blink overrides', () => {
      const openView = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.axolotl}
          size={72}
          animate={false}
          blinkStageOverride={0}
          testID="static-axolotl-open"
        />
      );
      expect(openView.getByTestId('static-axolotl-open')).toBeTruthy();
      expect(mockSharedValueCalls.length).toBe(0);
      expect(mockAnimatedStyleCalls.length).toBe(0);
      expect(mockFrameCallbackCalls.length).toBe(0);
      openView.unmount();
    });

    it('allocates ONLY 1 shared value (lightweightBreath) and 0 frame loops for animated lightweight FighterAvatar', () => {
      const view = render(
        <FighterAvatar
          character="Corgi"
          size={56}
          lightweight
          animate={true}
          testID="lw-breath-corgi"
        />
      );
      expect(view.getByTestId('lw-breath-corgi')).toBeTruthy();
      expect(mockSharedValueCalls.length).toBe(1);
      expect(mockFrameCallbackCalls.length).toBe(0);
      view.unmount();
    });
  });

  describe('2. Storage Preference First-Read Memory Cache & clearAll() Invalidation', () => {
    it('reads backing storage once on first get(), serves cached reads thereafter, and invalidates on clearAll()', () => {
      const backing = new Map<string, boolean | number | string>();
      backing.set('pref_bool', false);
      backing.set('pref_num', 1.25);

      const getBoolean = jest.fn((k: string) => backing.get(k) as boolean | undefined);
      const getNumber = jest.fn((k: string) => backing.get(k) as number | undefined);
      const set = jest.fn((k: string, v: string | number | boolean) => {
        backing.set(k, v);
      });
      const clearAll = jest.fn(() => {
        backing.clear();
      });

      const store: StorageLike = { getBoolean, getNumber, set, clearAll };
      const boolPref = createBoolPref(store, 'pref_bool', true);
      const numPref = createNumberPref(store, 'pref_num', 1.0, { min: 0.8, max: 1.5 });

      // First read hydrates from backing store
      expect(boolPref.get()).toBe(false);
      expect(numPref.get()).toBe(1.25);
      expect(getBoolean).toHaveBeenCalledTimes(1);
      expect(getNumber).toHaveBeenCalledTimes(1);

      // Repeated reads hit memory cache (0 extra backing store reads!)
      for (let i = 0; i < 20; i++) {
        expect(boolPref.get()).toBe(false);
        expect(numPref.get()).toBe(1.25);
      }
      expect(getBoolean).toHaveBeenCalledTimes(1);
      expect(getNumber).toHaveBeenCalledTimes(1);

      // set() updates cache & backing store without needing re-read
      boolPref.set(true);
      expect(boolPref.get()).toBe(true);
      expect(getBoolean).toHaveBeenCalledTimes(1);

      // clearAll() invalidates caches cleanly so defaults return
      store.clearAll!();
      expect(boolPref.get()).toBe(true);
      expect(numPref.get()).toBe(1.0);
      expect(getBoolean).toHaveBeenCalledTimes(2);
      expect(getNumber).toHaveBeenCalledTimes(2);
    });
  });

  describe('3. Reduced-Motion Single Module-Level Listener Singleton', () => {
    it('attaches at most ONE AccessibilityInfo listener across 30 mounted consumers', () => {
      const addSpy = jest.spyOn(AccessibilityInfo, 'addEventListener');
      addSpy.mockClear();

      const Consumer: React.FC = () => {
        const reduced = useReducedMotion();
        return <Text>{reduced ? 'R' : 'N'}</Text>;
      };

      const view = render(
        <View>
          {Array.from({ length: 30 }).map((_, idx) => (
            <Consumer key={idx} />
          ))}
        </View>
      );
      expect(addSpy.mock.calls.length).toBeLessThanOrEqual(1);
      act(() => {
        view.unmount();
      });
      addSpy.mockRestore();
    });
  });

  describe('4. Deferred Web Audio Heavy Convolver Setup', () => {
    it('creates zero ConvolverNodes or AnalyserNodes synchronously during live ensure(), warming them asynchronously', () => {
      const g = globalThis as Record<string, unknown>;
      const origWin = g.window;
      const createdConvolvers: unknown[] = [];
      const createdAnalysers: unknown[] = [];
      const connectChain = <T,>(dest: T): T => dest;
      const makeGain = () => ({
        gain: { value: 1, setValueAtTime: jest.fn(), setTargetAtTime: jest.fn(), linearRampToValueAtTime: jest.fn(), exponentialRampToValueAtTime: jest.fn(), cancelScheduledValues: jest.fn() },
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
        createConvolver: jest.fn(() => {
          const c = { buffer: null, connect: jest.fn(connectChain), disconnect: jest.fn() };
          createdConvolvers.push(c);
          return c;
        }),
        createAnalyser: jest.fn(() => {
          const a = { fftSize: 2048, smoothingTimeConstant: 0.8, getFloatTimeDomainData: jest.fn(), connect: jest.fn(connectChain), disconnect: jest.fn() };
          createdAnalysers.push(a);
          return a;
        }),
        createPeriodicWave: jest.fn(() => ({})),
        addEventListener: jest.fn(),
      };

      const MockAudioContext = jest.fn(() => mockCtx);
      g.window = { ...(typeof origWin === 'object' && origWin ? (origWin as object) : {}), AudioContext: MockAudioContext };

      try {
        jest.isolateModules(() => {
          const rn = require('react-native');
          const isoOrigOS = rn.Platform.OS;
          Object.defineProperty(rn.Platform, 'OS', { value: 'web', configurable: true });
          try {
            const { chip } = require('@/audio/chip');
            chip.ensure();
            expect(MockAudioContext).toHaveBeenCalledTimes(1);
            // First tap creates ONLY dry master/SFX chain: 0 ConvolverNodes & 0 AnalyserNodes synchronously!
            expect(createdConvolvers.length).toBe(0);
            expect(createdAnalysers.length).toBe(0);
            // Diagnostics lazily attaches AnalyserNode ONLY when Audio Studio calls getDiagnostics()
            chip.getDiagnostics();
            expect(createdAnalysers.length).toBe(1);
            chip.suspend();
          } finally {
            Object.defineProperty(rn.Platform, 'OS', { value: isoOrigOS, configurable: true });
          }
        });
      } finally {
        g.window = origWin;
      }
    });
  });
});
