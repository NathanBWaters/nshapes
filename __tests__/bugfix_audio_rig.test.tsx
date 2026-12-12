/**
 * Regression test suite for Audio, 16-Bone Rigs & Character Visuals bug fixes
 * (BUG-AR-01 through BUG-AR-30, excluding removed legacy Three.js 3D tests).
 */
import React from 'react';
import { PanResponder, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { render, fireEvent, act } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';
import { Path as SvgPath, Polygon as SvgPolygon } from 'react-native-svg';
import fs from 'node:fs';
import path from 'node:path';

import { chip } from '@/audio/chip';
import { ambience } from '@/audio/ambience';
import { band } from '@/audio/band';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  resetAudioConfigForTests,
  sanitizeAudioConfig,
  setAudioVolume,
} from '@/audio/config';
import { drum } from '@/audio/instruments';
import { audioFlags } from '@/audio/settings';
import { renderOffline, sfx, setMusicEnabled, setSfxEnabled, unlockAudio } from '@/audio';
import { AudioSlider, StepGrid16 } from '@/components/audio-studio/AudioControls';
import { StageTab } from '@/components/audio-studio/StageTab';
import { AudioStudio } from '@/components/audio-studio/AudioStudio';
import { SynthTab } from '@/components/audio-studio/SynthTab';
import { NO_ALERTS, type FightMood } from '@/audio/director';
import { useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { FIGHTER_MOTION } from '@/components/fighters/FighterAvatar';
import { CreatureDamageOverlay } from '@/components/creatures/CreatureDamageOverlay';
import { CreatureStage } from '@/components/creatures/CreatureStage';
import { FighterBuildAura } from '@/components/fighters/FighterBuildAura';
import { EnemyEffectsOverlay } from '@/components/enemies/EnemyEffectsOverlay';
import { getEnemyPersonality } from '@/components/enemies/enemyRegistry';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { FaceRig } from '@/rig/FaceRig';
import {
  CHARACTERS,
  COSMETICS_BY_ID,
  EMOTES,
  MANNEQUIN,
  RIG_REACTION_HOLD_MS,
  SkeletalRigRenderer,
  computeEyewearFit,
  sampleEmotePose,
} from '@/rig';
import { randomizeLoadoutForCharacter } from '@/rig/wardrobeStore';
import { __setAppActiveForTests } from '@/utils/appLifecycle';

const mockWithRepeat = jest.fn();
let mockReducedMotionFlag = false;

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotionFlag,
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View: RNView } = require('react-native');
  const MockIcon = (props: Record<string, unknown>) =>
    ReactActual.createElement(RNView, { testID: `mock-icon-${String(props.name ?? '')}` });
  return { __esModule: true, default: MockIcon };
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: jest.fn(), callbackId: 0, isActive: false }),
}));

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withRepeat: (...args: unknown[]) => {
      mockWithRepeat(...args);
      return actual.withRepeat(...args);
    },
  };
});

// ---------------------------------------------------------------------------
// Shared Mock Web Audio Context Builder (strict Web Audio validation)
// ---------------------------------------------------------------------------

interface ParamLogEntry {
  fn: string;
  value: number;
  time: number;
}

interface StrictMockAudioContext {
  ctx: AudioContext;
  state: AudioContextState;
  currentTime: number;
  createdOscillators: {
    stop: jest.Mock;
    disconnect: jest.Mock;
    start: jest.Mock;
    frequencyCalls: ParamLogEntry[];
  }[];
  createdSources: {
    stop: jest.Mock;
    disconnect: jest.Mock;
    start: jest.Mock;
  }[];
  createdGains: {
    disconnect: jest.Mock;
    gainCalls: ParamLogEntry[];
  }[];
  resume: jest.Mock;
}

function makeStrictAudioParam(log: ParamLogEntry[]) {
  let lastTime = -Infinity;
  return {
    value: 0,
    setValueAtTime: jest.fn((v: number, t: number) => {
      if (!Number.isFinite(v) || !Number.isFinite(t)) {
        throw new TypeError(`Non-finite AudioParam setValueAtTime(${v}, ${t})`);
      }
      log.push({ fn: 'setValueAtTime', value: v, time: t });
      lastTime = t;
    }),
    linearRampToValueAtTime: jest.fn((v: number, t: number) => {
      if (!Number.isFinite(v) || !Number.isFinite(t)) {
        throw new TypeError(`Non-finite linearRamp(${v}, ${t})`);
      }
      if (t < lastTime - 1e-9) {
        throw new RangeError(`Non-monotone linearRamp time ${t} < ${lastTime}`);
      }
      log.push({ fn: 'linearRampToValueAtTime', value: v, time: t });
      lastTime = t;
    }),
    exponentialRampToValueAtTime: jest.fn((v: number, t: number) => {
      if (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t)) {
        throw new RangeError(`Invalid exponentialRamp(${v}, ${t})`);
      }
      log.push({ fn: 'exponentialRampToValueAtTime', value: v, time: t });
      lastTime = t;
    }),
    setTargetAtTime: jest.fn((v: number, t: number, tc: number) => {
      if (!Number.isFinite(v) || !Number.isFinite(t) || !Number.isFinite(tc) || tc <= 0) {
        throw new RangeError(`Invalid setTargetAtTime(${v}, ${t}, ${tc})`);
      }
      log.push({ fn: 'setTargetAtTime', value: v, time: t });
    }),
    cancelScheduledValues: jest.fn(),
  };
}

function makeStrictAudioContext(opts: {
  initialTime?: number;
  offline?: boolean;
  startRendering?: () => Promise<AudioBuffer>;
  failOnSourceIndex?: number;
} = {}): StrictMockAudioContext {
  const createdOscillators: StrictMockAudioContext['createdOscillators'] = [];
  const createdSources: StrictMockAudioContext['createdSources'] = [];
  const createdGains: StrictMockAudioContext['createdGains'] = [];
  let sourceCount = 0;

  const mock: StrictMockAudioContext = {
    ctx: null as unknown as AudioContext,
    state: 'running',
    currentTime: opts.initialTime ?? 1.0,
    createdOscillators,
    createdSources,
    createdGains,
    resume: jest.fn(() => Promise.resolve()),
  };

  const makeNodeBase = () => ({
    connect: jest.fn(function (dest: unknown) {
      return dest;
    }),
    disconnect: jest.fn(),
  });

  const ctxObj: Record<string, unknown> = {
    sampleRate: 44100,
    get currentTime() {
      return mock.currentTime;
    },
    get state() {
      return mock.state;
    },
    destination: makeNodeBase(),
    resume: mock.resume,
    suspend: jest.fn(() => Promise.resolve()),
    createGain: jest.fn(() => {
      const gainCalls: ParamLogEntry[] = [];
      const node = {
        ...makeNodeBase(),
        gain: makeStrictAudioParam(gainCalls),
      };
      createdGains.push({ disconnect: node.disconnect, gainCalls });
      return node;
    }),
    createOscillator: jest.fn(() => {
      const frequencyCalls: ParamLogEntry[] = [];
      const node = {
        ...makeNodeBase(),
        type: 'sine',
        frequency: makeStrictAudioParam(frequencyCalls),
        detune: { value: 0 },
        setPeriodicWave: jest.fn(),
        start: jest.fn(),
        stop: jest.fn(),
      };
      createdOscillators.push({
        stop: node.stop,
        disconnect: node.disconnect,
        start: node.start,
        frequencyCalls,
      });
      return node;
    }),
    createBufferSource: jest.fn(() => {
      sourceCount += 1;
      if (opts.failOnSourceIndex && sourceCount === opts.failOnSourceIndex) {
        throw new Error('Injected createBufferSource failure');
      }
      const node = {
        ...makeNodeBase(),
        buffer: null,
        loop: false,
        start: jest.fn(),
        stop: jest.fn(),
      };
      createdSources.push({
        stop: node.stop,
        disconnect: node.disconnect,
        start: node.start,
      });
      return node;
    }),
    createBiquadFilter: jest.fn(() => ({
      ...makeNodeBase(),
      type: 'lowpass',
      frequency: makeStrictAudioParam([]),
      Q: { value: 1 },
      gain: { value: 0 },
    })),
    createDelay: jest.fn(() => ({
      ...makeNodeBase(),
      delayTime: makeStrictAudioParam([]),
    })),
    createConvolver: jest.fn(() => ({
      ...makeNodeBase(),
      buffer: null,
    })),
    createDynamicsCompressor: jest.fn(() => ({
      ...makeNodeBase(),
      threshold: { value: -12 },
      knee: { value: 6 },
      ratio: { value: 12 },
      attack: { value: 0.003 },
      release: { value: 0.1 },
    })),
    createWaveShaper: jest.fn(() => ({
      ...makeNodeBase(),
      curve: null,
      oversample: 'none',
    })),
    createStereoPanner: jest.fn(() => ({
      ...makeNodeBase(),
      pan: { value: 0 },
    })),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((channels: number, length: number, sr: number) => {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate: sr,
        duration: length / sr,
        getChannelData: (c: number) => data[c] ?? data[0],
      };
    }),
  };

  if (opts.offline) {
    ctxObj.startRendering =
      opts.startRendering ??
      jest.fn(() =>
        Promise.resolve({
          numberOfChannels: 1,
          length: 1024,
          sampleRate: 44100,
          duration: 1024 / 44100,
          getChannelData: () => new Float32Array(1024),
        } as unknown as AudioBuffer)
      );
  }

  mock.ctx = ctxObj as unknown as AudioContext;
  return mock;
}

// ---------------------------------------------------------------------------
// Audio Engine Regression Tests (BUG-AR-01 through BUG-AR-09, BUG-AR-30)
// ---------------------------------------------------------------------------

describe('Audio engine regression fixes (BUG-AR-01 .. BUG-AR-09, BUG-AR-30)', () => {
  beforeEach(() => {
    __setAppActiveForTests(true);
    resetAudioConfigForTests();
    setMusicEnabled(true);
    setSfxEnabled(true);
  });

  afterEach(() => {
    band.stop();
    ambience.stop();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('BUG-AR-01: renderOffline restores chip/audioFlags/config BEFORE startRendering resolves and guards unknown arrangements', async () => {
    const liveMock = makeStrictAudioContext({ initialTime: 2.0 });
    const restoreLive = chip.useContext(liveMock.ctx);
    let resolveRender!: (buf: AudioBuffer) => void;

    const g = globalThis as unknown as {
      OfflineAudioContext?: unknown;
      window?: { OfflineAudioContext?: unknown };
    };
    const origOffline = g.OfflineAudioContext;
    const origWinOffline = g.window?.OfflineAudioContext;

    class DeferredOfflineContext {
      constructor() {
        const inner = makeStrictAudioContext({
          offline: true,
          startRendering: () =>
            new Promise<AudioBuffer>((resolve) => {
              resolveRender = resolve;
            }),
        });
        return inner.ctx as unknown as DeferredOfflineContext;
      }
    }

    g.OfflineAudioContext = DeferredOfflineContext;
    if (g.window) g.window.OfflineAudioContext = DeferredOfflineContext;

    try {
      audioFlags.music = false;
      audioFlags.sfx = false;

      const renderPromise = renderOffline({
        plan: [{ arrangement: 'nonexistent_world_xyz', bars: 1 }],
        song: 'cloudline-drift',
      });

      // Synchronously BEFORE startRendering() resolves, live globals must already be restored!
      expect(chip.ctx).toBe(liveMock.ctx);
      expect(chip.isOffline).toBe(false);
      expect(audioFlags.music).toBe(false);
      expect(audioFlags.sfx).toBe(false);

      resolveRender({
        numberOfChannels: 1,
        length: 256,
        sampleRate: 44100,
        duration: 256 / 44100,
        getChannelData: () => new Float32Array(256),
      } as unknown as AudioBuffer);

      const buf = await renderPromise;
      expect(buf).not.toBeNull();
    } finally {
      g.OfflineAudioContext = origOffline;
      if (g.window) g.window.OfflineAudioContext = origWinOffline;
      restoreLive();
    }
  });

  it('BUG-AR-02: ChipEngine.ensure() recovers cleanly when live AudioContext is closed', () => {
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;

    const instances: StrictMockAudioContext[] = [];
    class FakeAudioContext {
      constructor() {
        const m = makeStrictAudioContext({ initialTime: 0.5 });
        instances.push(m);
        return m.ctx as unknown as FakeAudioContext;
      }
    }

    const chipInternals = chip as unknown as {
      live: AudioContext | null;
      ctx: AudioContext | null;
    };
    const prevLive = chipInternals.live;
    const prevCtx = chipInternals.ctx;
    chipInternals.live = null;
    chipInternals.ctx = null;

    g.AudioContext = FakeAudioContext;
    if (g.window) g.window.AudioContext = FakeAudioContext;

    try {
      expect(chip.ensure()).toBe(true);
      expect(instances).toHaveLength(1);
      expect(chip.liveContext).toBe(instances[0].ctx);

      instances[0].state = 'closed';

      expect(chip.ensure()).toBe(true);
      expect(instances).toHaveLength(2);
      expect(chip.liveContext).toBe(instances[1].ctx);
      expect(chip.ctx).toBe(instances[1].ctx);
    } finally {
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      chipInternals.live = prevLive;
      chipInternals.ctx = prevCtx;
    }
  });

  it('BUG-AR-03: ChipEngine tone/play/noise reject NaN/<=0 params and never produce reversed short-duration ramps', () => {
    const mock = makeStrictAudioContext({ initialTime: 1.0 });
    const restore = chip.useContext(mock.ctx);
    try {
      expect(() =>
        chip.tone({ voice: 'pulse1', freq: Number.NaN, at: 1.0, dur: 0.1 })
      ).not.toThrow();
      expect(() =>
        chip.tone({ voice: 'pulse1', freq: -440, at: 1.0, dur: 0.1 })
      ).not.toThrow();
      expect(() =>
        chip.tone({ voice: 'pulse1', freq: 440, at: 1.0, dur: 0 })
      ).not.toThrow();
      expect(() =>
        chip.tone({ voice: 'pulse1', freq: 440, at: 1.0, dur: -0.2 })
      ).not.toThrow();

      expect(() =>
        chip.tone({
          voice: 'pulse1',
          freq: 440,
          at: 1.0,
          dur: 0.005,
          slideTo: -100,
          vol: Number.NaN,
        })
      ).not.toThrow();

      const patch = FACTORY_AUDIO_CONFIG.instruments.bell;
      expect(() =>
        chip.play(patch, { freq: -220, at: 1.0, dur: 0.2 })
      ).not.toThrow();
      expect(() =>
        chip.play(patch, { freq: 440, at: 1.0, dur: Number.NaN })
      ).not.toThrow();
      expect(() =>
        chip.play(patch, { freq: 440, at: 1.0, dur: 0.05, slideTo: -50, vol: Number.NaN })
      ).not.toThrow();

      expect(() =>
        chip.noise({ at: 1.0, dur: -0.1, vol: 0.5 })
      ).not.toThrow();
      expect(() =>
        chip.noise({
          at: 1.0,
          dur: 0.05,
          vol: Number.NaN,
          filter: Number.NaN,
          sweepTo: -10,
          attack: -0.02,
        })
      ).not.toThrow();
    } finally {
      restore();
    }
  });

  it('BUG-AR-04: Ambience cleans up partial sources/nodes when startBed throws and skips OfflineAudioContext', () => {
    const failMock = makeStrictAudioContext({ failOnSourceIndex: 2 });
    const restoreFail = chip.useContext(failMock.ctx);
    try {
      ambience.setBiome('camp');
      expect(ambience.isPlaying).toBe(false);
      expect(failMock.createdSources).toHaveLength(1);
      expect(failMock.createdSources[0].stop).toHaveBeenCalledTimes(1);
      expect(failMock.createdSources[0].disconnect).toHaveBeenCalled();
      expect(failMock.createdOscillators).toHaveLength(1);
      expect(failMock.createdOscillators[0].stop).toHaveBeenCalledTimes(1);
      expect(failMock.createdOscillators[0].disconnect).toHaveBeenCalled();
    } finally {
      ambience.stop();
      restoreFail();
    }

    const chipInternals = chip as unknown as { live: AudioContext | null };
    const prevLive = chipInternals.live;
    chipInternals.live = null;
    const offlineMock = makeStrictAudioContext({ offline: true });
    const restoreOffline = chip.useContext(offlineMock.ctx);
    try {
      expect(chip.isOffline).toBe(true);
      ambience.setBiome('camp');
      expect(ambience.isPlaying).toBe(false);
      expect(offlineMock.createdSources).toHaveLength(0);
    } finally {
      ambience.stop();
      restoreOffline();
      chipInternals.live = prevLive;
    }
  });

  it('BUG-AR-05: Offline SFX reel does not poison live lastPlayed timestamps when live clock is earlier', async () => {
    const g = globalThis as unknown as {
      OfflineAudioContext?: unknown;
      window?: { OfflineAudioContext?: unknown };
    };
    const origOffline = g.OfflineAudioContext;
    const origWinOffline = g.window?.OfflineAudioContext;
    class InstantOfflineContext {
      constructor() {
        return makeStrictAudioContext({ offline: true }).ctx as unknown as InstantOfflineContext;
      }
    }
    g.OfflineAudioContext = InstantOfflineContext;
    if (g.window) g.window.OfflineAudioContext = InstantOfflineContext;

    const liveMock = makeStrictAudioContext({ initialTime: 0.1 });
    const restoreLive = chip.useContext(liveMock.ctx);
    try {
      await renderOffline({
        sfxReel: Array.from({ length: 10 }, () => 'coin' as const),
      });

      const oscBefore = liveMock.createdOscillators.length;
      sfx('coin');
      expect(liveMock.createdOscillators.length).toBeGreaterThan(oscBefore);
    } finally {
      g.OfflineAudioContext = origOffline;
      if (g.window) g.window.OfflineAudioContext = origWinOffline;
      restoreLive();
    }
  });

  it('BUG-AR-06: band offline renders snapshot soloWeapon/cooldowns, suppress slowMoDefeat timers, and normalize fighterCall keys', () => {
    jest.useFakeTimers();
    const liveMock = makeStrictAudioContext({ initialTime: 2.0 });
    const restore = chip.useContext(liveMock.ctx);
    try {
      band.play('meadow');
      band.setSoloWeapon('blast-powder');
      expect(band.isPlaying).toBe(true);

      const haltSpy = jest.spyOn(band, 'halt');
      band.renderScript(
        1.0,
        [
          {
            at: 0.1,
            run: (b) => {
              b.slowMoDefeat({ boss: true });
              b.fighterCall('Chill Capybara');
            },
          },
        ],
        0.05
      );

      expect(band.soloWeapon).toBe('blast-powder');
      jest.advanceTimersByTime(500);
      expect(haltSpy).not.toHaveBeenCalled();
      expect(band.isPlaying).toBe(true);

      liveMock.currentTime = 10.0;
      expect(band.fighterCall('Chill Capybara')).toBe(true);
      expect(band.fighterCall('chill capybara')).toBe(false);
      liveMock.currentTime = 0.2;
      expect(band.fighterCall('Chill Capybara')).toBe(true);
    } finally {
      band.setSoloWeapon(null);
      band.stop();
      restore();
    }
  });

  it('BUG-AR-07: band.refreshLiveConfig() preserves Free Play lounge & Story Hero Ionian mixes', () => {
    const liveMock = makeStrictAudioContext({ initialTime: 1.0 });
    const restore = chip.useContext(liveMock.ctx);
    try {
      band.playScreenMusic('freeplay');
      expect(band.currentMix.lounge).toBe(true);
      expect(band.currentMix.filterHz).toBe(4200);
      band.refreshLiveConfig();
      expect(band.currentMix.lounge).toBe(true);
      expect(band.currentMix.filterHz).toBe(4200);

      band.playScreenMusic('storyHero');
      expect(band.currentMix.mode).toBe('ionian');
      band.refreshLiveConfig();
      expect(band.currentMix.mode).toBe('ionian');
    } finally {
      band.stop();
      restore();
    }
  });

  it('BUG-AR-08: sanitizeAudioConfig preserves default drum space and setAudioVolume rejects NaN', () => {
    const sanitized = sanitizeAudioConfig({
      drums: {
        voices: {
          timpani: { gain: 0.9 },
        },
      },
    });
    expect(FACTORY_AUDIO_CONFIG.drums.voices.timpani.space).toBe('default');
    expect(sanitized.drums.voices.timpani.space).toBe('default');

    setAudioVolume('master', 0.75);
    expect(AudioConfigStore.getDraft().volumes.master).toBe(0.75);
    setAudioVolume('master', Number.NaN);
    setAudioVolume('master', Number.POSITIVE_INFINITY);
    expect(AudioConfigStore.getDraft().volumes.master).toBe(0.75);
  });

  it('BUG-AR-09: drum("impactPunch") scales toneDecay linearly (not squared) and forwards space', () => {
    const liveMock = makeStrictAudioContext({ initialTime: 1.0 });
    const restore = chip.useContext(liveMock.ctx);
    try {
      AudioConfigStore.update((d) => {
        d.drums.voices.impactPunch.toneDecay = 0.096;
      });
      const playSpy = jest.spyOn(chip, 'play');
      drum('impactPunch', 1.5, 1, 'sfx', 0, false, 'A', 'hall');
      expect(playSpy).toHaveBeenCalledTimes(1);
      const opts = playSpy.mock.calls[0][1];
      expect(opts.dur).toBeCloseTo(0.096, 4);
      expect(opts.space).toBe('hall');
    } finally {
      restore();
    }
  });

  it('BUG-AR-30 (RT-09): ChipEngine.ensure() probes autoplay at most once without pre-gesture resume spam, starts immediately when running, and unlocks on unlockAudio()', () => {
    const origOS = Platform.OS;
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
      navigator?: {
        userActivation?: { hasBeenActive?: boolean };
        getAutoplayPolicy?: (type: string) => 'allowed' | 'allowed-muted' | 'disallowed';
      };
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;
    const origNav = g.navigator;

    const ctorSpy = jest.fn();
    let nextInitialState: AudioContextState = 'suspended';
    let createdMock: StrictMockAudioContext | null = null;
    class WebAudioContextMock {
      constructor() {
        ctorSpy();
        createdMock = makeStrictAudioContext({ initialTime: 0 });
        createdMock.state = nextInitialState;
        return createdMock.ctx as unknown as WebAudioContextMock;
      }
    }

    const chipInternals = chip as unknown as {
      live: AudioContext | null;
      ctx: AudioContext | null;
      gestureUnlocked: boolean;
      autoplayBlocked: boolean;
      lastAwaitingGesture: boolean;
    };
    const prevLive = chipInternals.live;
    const prevCtx = chipInternals.ctx;
    const prevUnlocked = chipInternals.gestureUnlocked;
    const prevBlocked = chipInternals.autoplayBlocked;
    const prevAwaiting = chipInternals.lastAwaitingGesture;
    const resetChip = () => {
      chipInternals.live = null;
      chipInternals.ctx = null;
      chipInternals.gestureUnlocked = false;
      chipInternals.autoplayBlocked = false;
      chipInternals.lastAwaitingGesture = false;
      ctorSpy.mockClear();
      createdMock = null;
    };

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    g.AudioContext = WebAudioContextMock;
    if (g.window) g.window.AudioContext = WebAudioContextMock;

    try {
      // 1. Explicit getAutoplayPolicy('audiocontext') === 'disallowed': zero AudioContext constructed before gesture
      resetChip();
      Object.defineProperty(globalThis, 'navigator', {
        value: {
          userActivation: { hasBeenActive: false },
          getAutoplayPolicy: () => 'disallowed',
        },
        configurable: true,
      });
      expect(chip.ensure()).toBe(false);
      expect(chip.ensure()).toBe(false);
      expect(ctorSpy).not.toHaveBeenCalled();
      expect(chip.isAwaitingUserGesture).toBe(true);

      unlockAudio();
      expect(ctorSpy).toHaveBeenCalledTimes(1);
      expect(createdMock!.resume).toHaveBeenCalledTimes(1);

      // 2. Unknown policy + browser enforces autoplay (ctx starts 'suspended'):
      //    probes once without calling resume(), does not re-construct or queue at t=0, and unlocks cleanly on unlockAudio()
      resetChip();
      nextInitialState = 'suspended';
      Object.defineProperty(globalThis, 'navigator', {
        value: { userActivation: { hasBeenActive: false } },
        configurable: true,
      });
      expect(chip.ensure()).toBe(false);
      expect(chip.ensure()).toBe(false);
      expect(ctorSpy).toHaveBeenCalledTimes(1);
      expect(createdMock!.resume).not.toHaveBeenCalled();
      expect(chip.isAwaitingUserGesture).toBe(true);

      unlockAudio();
      expect(ctorSpy).toHaveBeenCalledTimes(1);
      expect(createdMock!.resume).toHaveBeenCalledTimes(1);

      // While still suspended on Web, non-gesture ensure() returns false to avoid queueing at t=0
      expect(chip.ensure()).toBe(false);

      createdMock!.state = 'running';
      expect(chip.ensure()).toBe(true);
      expect(chip.isAwaitingUserGesture).toBe(false);

      // 3. Browser permits autoplay (Chrome MEI / installed PWA / Safari Allow Auto-Play):
      //    ctx starts 'running' even with hasBeenActive === false -> starts immediately on load!
      resetChip();
      nextInitialState = 'running';
      expect(chip.ensure()).toBe(true);
      expect(ctorSpy).toHaveBeenCalledTimes(1);
      expect(createdMock!.resume).not.toHaveBeenCalled();
      expect(chip.isAwaitingUserGesture).toBe(false);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      Object.defineProperty(globalThis, 'navigator', {
        value: origNav,
        configurable: true,
      });
      chipInternals.live = prevLive;
      chipInternals.ctx = prevCtx;
      chipInternals.gestureUnlocked = prevUnlocked;
      chipInternals.autoplayBlocked = prevBlocked;
      chipInternals.lastAwaitingGesture = prevAwaiting;
    }
  });
});

// ---------------------------------------------------------------------------
// Audio Studio UI Regression Tests (BUG-AR-10 .. BUG-AR-11)
// ---------------------------------------------------------------------------

describe('Audio Studio UI regression fixes (BUG-AR-10 .. BUG-AR-11)', () => {
  beforeEach(() => {
    __setAppActiveForTests(true);
    resetAudioConfigForTests();
  });

  afterEach(() => {
    band.stop();
    ambience.stop();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('BUG-AR-10: AudioSlider keeps PanResponder stable across value updates & StepGrid16 allows typing', () => {
    const createSpy = jest.spyOn(PanResponder, 'create');
    const onChange = jest.fn();
    const { rerender } = render(
      <AudioSlider label="Test Gain" value={0.5} min={0} max={1} step={0.05} onChange={onChange} />
    );
    const initialCalls = createSpy.mock.calls.length;
    rerender(
      <AudioSlider label="Test Gain" value={0.75} min={0} max={1} step={0.05} onChange={onChange} />
    );
    rerender(
      <AudioSlider label="Test Gain" value={0.9} min={0} max={1} step={0.05} onChange={onChange} />
    );
    expect(createSpy.mock.calls.length).toBe(initialCalls);

    const onPattern = jest.fn();
    const grid = render(
      <StepGrid16
        label="Kick"
        pattern="x...x...x...x..."
        tokens={['.', 'x']}
        onChange={onPattern}
      />
    );
    const input = grid.UNSAFE_getByType(TextInput);
    expect(input.props.maxLength).toBeUndefined();
    fireEvent.changeText(input, 'xx...x...x...x...');
    expect(onPattern).toHaveBeenCalledWith('xx...x...x...x..');
  });

  it('BUG-AR-11: StageTab clears Kill-Cam timers on unmount, AudioStudio stops auditioned ambience, SynthTab LP default matches track mode', () => {
    jest.useFakeTimers();
    const slowMoSpy = jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => undefined);
    const shatterSpy = jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => undefined);
    jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => undefined);

    const sampleMood: FightMood = {
      arrangement: 'meadow',
      boss: false,
      status: 'playing',
      paused: false,
      hearts: 4,
      maxHearts: 4,
      timeLeft: 120,
      timeTotal: 120,
      foeHp: 1,
      wave: 0,
      waves: 1,
      combo: 0,
      hotStreak: false,
      evolutions: [],
      evolutionEndsMs: Infinity,
      idleMs: 0,
      frozen: false,
      weapons: [],
      alerts: NO_ALERTS,
    };

    const stage = render(
      <StageTab
        cfg={FACTORY_AUDIO_CONFIG}
        mood={sampleMood}
        running={false}
        onPatchMood={jest.fn()}
        onStartWithMood={jest.fn()}
        onStop={jest.fn()}
      />
    );
    fireEvent.press(stage.getByText('Kill-Cam 3-Beat Arc'));
    stage.unmount();
    jest.advanceTimersByTime(600);
    expect(slowMoSpy).not.toHaveBeenCalled();
    expect(shatterSpy).not.toHaveBeenCalled();

    const liveMock = makeStrictAudioContext({ initialTime: 1.0 });
    const restore = chip.useContext(liveMock.ctx);
    const stopAmbSpy = jest.spyOn(ambience, 'stop');
    try {
      const studio = render(<AudioStudio initialTab="synth" />);
      fireEvent.press(studio.getByText('Biome Ambience Beds (4 Profiles + 10-Biome Map)'));
      fireEvent.press(studio.getByText('Campfire Crackle'));
      stopAmbSpy.mockClear();
      studio.unmount();
      expect(stopAmbSpy).toHaveBeenCalled();
    } finally {
      restore();
    }

    const cfgTrackedOff = AudioConfigStore.getDraft();
    const bellPatch = {
      ...cfgTrackedOff.instruments.bell,
      lp: { hz: 2400, q: 0.7 },
    };
    const customCfg = {
      ...cfgTrackedOff,
      instruments: { ...cfgTrackedOff.instruments, bell: bellPatch },
    };
    const synth = render(
      <SynthTab cfg={customCfg} activeAmbience={null} onToggleAmbience={jest.fn()} />
    );
    expect(synth.getByText('LP Cutoff (Hz)')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// 16-Bone Rig, Creatures, Fighters, Enemies & Wardrobe (BUG-AR-18 .. BUG-AR-28)
// ---------------------------------------------------------------------------

describe('Rigs, creatures, fighters, enemies & wardrobe regression fixes (BUG-AR-18 .. BUG-AR-28)', () => {
  afterEach(() => {
    mockReducedMotionFlag = false;
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('BUG-AR-18: useCreatureMotion with animate=false (all 14 skeletal fighters) releases activeReaction instead of locking forever', () => {
    jest.useFakeTimers();
    let handle!: ReturnType<typeof useCreatureMotion>;
    const Harness = ({
      reaction,
    }: {
      reaction?: { type: 'throw' | 'parry'; id: number } | null;
    }) => {
      handle = useCreatureMotion(FIGHTER_MOTION, {
        name: 'Chill Capybara',
        size: 120,
        mood: 'idle',
        healthState: 'pristine',
        personality: {
          breathCycleMs: 2600,
          breathIntensity: 1,
          earSwayDeg: 4,
          tailCycleMs: 1800,
          tailWagDeg: 6,
          idleTiltDeg: 2,
        },
        pivots: {
          head: { x: 50, y: 46 },
          leftEar: { x: 34, y: 28 },
          rightEar: { x: 66, y: 28 },
          tail: { x: 24, y: 68 },
          paws: { x: 50, y: 74 },
        },
        massClass: 'heavy',
        reaction: reaction ?? null,
        animate: false,
        lively: false,
        interactive: false,
      });
      return <View testID="motion-harness" />;
    };

    const view = render(<Harness reaction={null} />);
    expect(handle.activeReaction).toBeNull();

    view.rerender(<Harness reaction={{ type: 'throw', id: 1 }} />);
    expect(handle.activeReaction).toBe('throw');

    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(handle.activeReaction).toBeNull();

    view.rerender(<Harness reaction={{ type: 'parry', id: 2 }} />);
    expect(handle.activeReaction).toBe('parry');
    act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(handle.activeReaction).toBeNull();
  });

  it('BUG-AR-19: SkeletalRigRenderer auto-clears mount-time reaction and survives reducedMotion toggle without stranding reaction', () => {
    jest.useFakeTimers();
    const capybara = CHARACTERS.find((c) => c.id === 'chill_capybara') ?? CHARACTERS[0];
    const FaceRigInner = ((FaceRig as unknown as { type?: React.ComponentType }).type ??
      FaceRig) as React.ComponentType<Record<string, unknown>>;
    const view = render(
      <SkeletalRigRenderer
        character={capybara}
        size={120}
        reaction={{ type: 'parry', id: 99 }}
      />
    );

    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('counter_parry');

    // Toggle reducedMotion via app hook mid-reaction — timer must NOT be cancelled & stranded
    mockReducedMotionFlag = true;
    view.rerender(
      <SkeletalRigRenderer
        character={capybara}
        size={120}
        reaction={{ type: 'parry', id: 99 }}
      />
    );
    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('counter_parry');

    act(() => {
      jest.advanceTimersByTime((RIG_REACTION_HOLD_MS.parry ?? 850) + 120);
    });
    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('neutral');
  });

  it('BUG-AR-20: CreatureDamageOverlay nests headStyle and badgePopStyle/sweatStyle so transforms compose', () => {
    const headStyle = { transform: [{ rotate: '14deg' }] };
    mockReducedMotionFlag = true;
    const tree = render(
      <CreatureDamageOverlay
        healthState="battered"
        headStyle={headStyle}
        animate={false}
      />
    );
    const json = JSON.stringify(tree.toJSON());
    expect(json).toContain('14deg');
    const rootJson = tree.toJSON() as {
      children?: { props?: { style?: unknown }; children?: unknown[] }[];
    };
    const headWrappers = (rootJson.children ?? []).filter((node) => {
      const st = node?.props?.style;
      return Array.isArray(st) && st.some((item) => item && item.transform?.[0]?.rotate === '14deg');
    });
    expect(headWrappers.length).toBeGreaterThanOrEqual(2);
    for (const w of headWrappers) {
      const styles = w.props?.style as { transform?: unknown }[];
      const transformEntries = styles.filter((s) => s && s.transform);
      expect(transformEntries).toHaveLength(1);
    }
  });

  it('BUG-AR-21: CreatureStage preserves shadow.style & width while nesting direct lift coupling', () => {
    const StageHarness = () => {
      const bodyTy = useSharedValue(-6);
      return (
        <CreatureStage
          size={120}
          testID="stage-test"
          accessibilityLabel="Test stage"
          interactive={false}
          onPress={jest.fn()}
          rigRootStyle={undefined}
          rig={<View />}
          shadow={{
            testID: 'coupled-shadow',
            minWidth: 44,
            minHeight: 12,
            style: { transform: [{ translateX: 11 }] },
            bodyTy,
          }}
        />
      );
    };
    const tree = render(<StageHarness />);
    const shadowNode = tree.getByTestId('coupled-shadow');
    const styleArr = shadowNode.props.style as Record<string, unknown>[];
    expect(styleArr.some((s) => s && typeof s.width === 'number')).toBe(true);
    const transformEntries = styleArr.filter((s) => s && s.transform);
    expect(transformEntries).toHaveLength(1);
    expect(
      (transformEntries[0].transform as { translateX?: number }[])[0].translateX
    ).toBe(11);
    expect(shadowNode.children.length).toBe(1);
  });

  it('BUG-AR-22: CosmeticThumb scopes SVG gradient IDs per instance via useId to prevent swatch color collisions', () => {
    const gradItem =
      Object.values(COSMETICS_BY_ID).find((c) => {
        const shapes = c.renderFront?.(
          MANNEQUIN.defaultSockets,
          c.defaultColors,
          'orange_tabby'
        );
        return shapes?.some((s) => 'gradient' in s || 'radialGradient' in s);
      }) ?? Object.values(COSMETICS_BY_ID)[0];

    const tree = render(
      <View>
        <CosmeticThumb item={gradItem} colors={gradItem.defaultColors} testID="thumb-a" />
        <CosmeticThumb
          item={gradItem}
          colors={{ ...gradItem.defaultColors, primary: '#10B981' }}
          testID="thumb-b"
        />
      </View>
    );

    const ids: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      const el = node as { type?: string; props?: { id?: string }; children?: unknown[] };
      if ((el.type === 'LinearGradient' || el.type === 'RadialGradient') && el.props?.id) {
        ids.push(el.props.id);
      }
      if (el.children) el.children.forEach(walk);
    };
    walk(tree.toJSON());

    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('BUG-AR-23: FighterBuildAura gates infinite orbit spin loop on theme.evolved', () => {
    mockWithRepeat.mockClear();

    const baseTheme = {
      id: 'ember',
      label: 'Ember',
      dominantRole: 'damage' as const,
      primary: '#F97316',
      secondary: '#FDE047',
      glow: '#FB923C',
      evolved: false,
    };

    const view = render(<FighterBuildAura theme={baseTheme} size={120} />);
    expect(mockWithRepeat.mock.calls.length).toBe(1);

    mockWithRepeat.mockClear();
    view.rerender(<FighterBuildAura theme={{ ...baseTheme, evolved: true }} size={120} />);
    expect(mockWithRepeat.mock.calls.length).toBe(1);
  });

  it('BUG-AR-24: EnemyEffectsOverlay uses unified @/hooks/useReducedMotion hook', () => {
    mockReducedMotionFlag = true;
    const view = render(
      <EnemyEffectsOverlay
        activeReaction="attack"
        reactionId={1}
        mood="enraged"
        personality={getEnemyPersonality('Goblin Scout')}
      />
    );
    expect(view.toJSON()).toBeTruthy();
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/enemies/EnemyEffectsOverlay.tsx'),
      'utf8'
    );
    expect(src).toContain("from '@/hooks/useReducedMotion'");
    expect(src).not.toMatch(/import[\s\S]*?useReducedMotion[\s\S]*?from 'react-native-reanimated'/);
  });

  it('BUG-AR-25: StyleStoreModal clamps wide desktop character bar right-scroll and syncs 3D clip on Reset/Surprise', () => {
    const RN = require('react-native');
    const dimSpy = jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({
      width: 1280,
      height: 800,
      scale: 1,
      fontScale: 1,
    });
    const scrollToSpy = jest.fn();
    const origScrollTo = (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo;
    (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo = scrollToSpy;
    try {
      const view = render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 1280, height: 800 },
            insets: { top: 0, left: 0, right: 0, bottom: 0 },
          }}
        >
          <WardrobeProvider>
            <StyleStoreModal visible onClose={jest.fn()} />
          </WardrobeProvider>
        </SafeAreaProvider>
      );

      const switcher = view.getByTestId('style-store-char-switcher');
      const charScroll = switcher.findByType(ScrollView);
      fireEvent(charScroll, 'layout', { nativeEvent: { layout: { width: 600, height: 48 } } });
      fireEvent(charScroll, 'contentSizeChange', 900, 48);

      const rightBtn = view.getByTestId('style-store-char-scroll-right');
      fireEvent.press(rightBtn);
      fireEvent.press(rightBtn);
      fireEvent.press(rightBtn);

      const xs = scrollToSpy.mock.calls.map((c: [{ x?: number }]) => c[0]?.x ?? 0);
      expect(xs).toEqual([280, 300, 300]);
    } finally {
      dimSpy.mockRestore();
      (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo = origScrollTo;
    }
  });

  it('BUG-AR-26: SkeletalRigRenderer two-pass ink strokeWidth applies to star and sparkle shapes', () => {
    const liveArmChar = CHARACTERS.find((c) => Boolean(c.liveArm)) ?? CHARACTERS[0];
    const customChar = {
      ...liveArmChar,
      parts: {
        ...liveArmChar.parts,
        torsoBase: [
          {
            kind: 'star' as const,
            cx: 50,
            cy: 64,
            outer: 10,
            inner: 5,
            fill: '#FFD700',
            stroke: 'ink',
            strokeWidth: 1.5,
          },
          {
            kind: 'sparkle' as const,
            cx: 50,
            cy: 64,
            r: 7,
            fill: '#FFFFFF',
            stroke: 'ink',
            strokeWidth: 1.4,
          },
        ],
      },
    };
    const tree = render(<SkeletalRigRenderer character={customChar} size={120} />);
    const polygonWidths = tree
      .UNSAFE_getAllByType(SvgPolygon)
      .map((n) => n.props.strokeWidth)
      .filter((w): w is number => typeof w === 'number');
    const sparkleWidths = tree
      .UNSAFE_getAllByType(SvgPath)
      .filter((n) => typeof n.props.d === 'string' && n.props.d.startsWith('M 50 57 Q 50 64 57 64'))
      .map((n) => n.props.strokeWidth)
      .filter((w): w is number => typeof w === 'number');

    expect(polygonWidths.some((w) => w >= 4)).toBe(true);
    expect(polygonWidths.some((w) => w === 0)).toBe(true);
    expect(sparkleWidths.some((w) => w >= 4)).toBe(true);
    expect(sparkleWidths.some((w) => w === 0)).toBe(true);
  });

  it('BUG-AR-27: randomizeLoadoutForCharacter never leaks locked eyeStyles when catalog.eyeStyles is empty []', () => {
    for (let i = 0; i < 40; i++) {
      const loadout = randomizeLoadoutForCharacter(
        {
          bySlot: { hat: [], eyewear: [], neck: [], outfit: [], cape: [], prop: [] },
          eyeStyles: [],
          emotes: [],
        },
        () => 0.1
      );
      expect(loadout.eyeStyle).toBe('default');
    }
  });

  it('BUG-AR-28: sampleEmotePose and computeEyewearFit guard NaN / Infinity / zero inputs', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const pose = sampleEmotePose(EMOTES[0], bad);
      for (const bone of Object.values(pose.bones)) {
        expect(Number.isFinite(bone.tx)).toBe(true);
        expect(Number.isFinite(bone.ty)).toBe(true);
        expect(Number.isFinite(bone.rot)).toBe(true);
        expect(Number.isFinite(bone.scaleX)).toBe(true);
        expect(Number.isFinite(bone.scaleY)).toBe(true);
      }
    }

    const fit = computeEyewearFit(
      { x: 50, y: 42, eyeSpan: 0, templeX: 25, angle: 0 },
      { lensWidth: 0, lensHeight: Number.NaN, bridgeOffsetRatio: Number.NaN }
    );
    expect(Number.isFinite(fit.lensWidth)).toBe(true);
    expect(fit.lensWidth).toBeGreaterThan(0);
    expect(Number.isFinite(fit.lensHeight)).toBe(true);
    expect(fit.lensHeight).toBeGreaterThan(0);
    expect(Number.isFinite(fit.bridgeY)).toBe(true);
    expect(Number.isFinite(fit.leftCenter.x)).toBe(true);
    expect(Number.isFinite(fit.rightCenter.x)).toBe(true);
  });
});
