/**
 * Regression tests for Phase-B Audio & Music lifecycle fixes (#84 #21–#26):
 *  - Chip.dyingVoices / armDyingFlush re-arming (staggered fades, lookahead steals, useContext restore)
 *  - Chip.reserveVoice sweep-line instantaneous polyphony (never drops sustained pads on sequential notes)
 *  - Chip.duck() & Chip.duckSfx() Firefox gain-anchor fallback when cancelAndHoldAtTime is absent
 *  - Band.schedule missed-downbeat step-16 off-by-one + startBar + pendingSong + introStepsLeft guard
 *  - subscribeAppActive synchronous ambience teardown & post-resume sync (zero leak, zero double-play)
 *  - Audio Studio CuesTab header showing all 14 fighter voices
 */
import fs from 'fs';
import path from 'path';
import { Platform } from 'react-native';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  ambience,
  band,
  isAudioAwaitingGesture,
  probeAutoplay,
  setMusicEnabled,
  setSfxEnabled,
  subscribeAudioUnlock,
  unlockAudio,
} from '@/audio';
import { chip } from '@/audio/chip';
import { resetAudioConfigForTests } from '@/audio/config';

interface SpyParam {
  value: number;
  setValueAtTime: jest.Mock;
  linearRampToValueAtTime: jest.Mock;
  exponentialRampToValueAtTime: jest.Mock;
  setTargetAtTime: jest.Mock;
  cancelScheduledValues: jest.Mock;
  cancelAndHoldAtTime?: jest.Mock;
}

function makeParam(initial = 1, withCancelAndHold = true): SpyParam {
  const param: SpyParam = {
    value: initial,
    setValueAtTime: jest.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: jest.fn(),
    exponentialRampToValueAtTime: jest.fn(),
    setTargetAtTime: jest.fn(),
    cancelScheduledValues: jest.fn(),
  };
  if (withCancelAndHold) {
    param.cancelAndHoldAtTime = jest.fn();
  }
  return param;
}

interface SpyLiveContext {
  ctx: AudioContext & { currentTime: number; state: AudioContextState };
  sources: { start: jest.Mock; stop: jest.Mock; disconnect: jest.Mock; onended: (() => void) | null }[];
  gains: { gain: SpyParam; connect: jest.Mock; disconnect: jest.Mock }[];
  resumeMock: jest.Mock;
  suspendMock: jest.Mock;
  resolveResume: () => void;
}

function makeSpyLiveContext(opts: { withCancelAndHold?: boolean; autoResolveResume?: boolean } = {}): SpyLiveContext {
  const { withCancelAndHold = true, autoResolveResume = true } = opts;
  const sources: SpyLiveContext['sources'] = [];
  const gains: SpyLiveContext['gains'] = [];
  let pendingResumeResolve: (() => void) | null = null;

  const makeNode = (extra: Record<string, unknown> = {}) => {
    const node = {
      connect: jest.fn((dest: unknown) => dest),
      disconnect: jest.fn(),
      ...extra,
    };
    return node;
  };

  const ctxObj: Record<string, unknown> = {
    sampleRate: 44100,
    currentTime: 10.0,
    state: 'running' as AudioContextState,
    destination: makeNode(),
    createGain: jest.fn(() => {
      const g = makeNode({ gain: makeParam(1, withCancelAndHold) }) as SpyLiveContext['gains'][number];
      gains.push(g);
      return g;
    }),
    createOscillator: jest.fn(() => {
      const src = makeNode({
        type: 'sine',
        frequency: makeParam(440, withCancelAndHold),
        detune: makeParam(0, withCancelAndHold),
        setPeriodicWave: jest.fn(),
        start: jest.fn(),
        stop: jest.fn(),
        onended: null,
      }) as unknown as SpyLiveContext['sources'][number];
      sources.push(src);
      return src;
    }),
    createBufferSource: jest.fn(() => {
      const src = makeNode({
        buffer: null,
        loop: false,
        playbackRate: makeParam(1, withCancelAndHold),
        start: jest.fn(),
        stop: jest.fn(),
        onended: null,
      }) as unknown as SpyLiveContext['sources'][number];
      sources.push(src);
      return src;
    }),
    createBiquadFilter: jest.fn(() =>
      makeNode({
        type: 'lowpass',
        frequency: makeParam(1000, withCancelAndHold),
        Q: makeParam(1, withCancelAndHold),
        gain: makeParam(0, withCancelAndHold),
      })
    ),
    createDelay: jest.fn(() => makeNode({ delayTime: makeParam(0.25, withCancelAndHold) })),
    createConvolver: jest.fn(() => makeNode({ buffer: null })),
    createDynamicsCompressor: jest.fn(() =>
      makeNode({
        threshold: makeParam(-12, withCancelAndHold),
        knee: makeParam(6, withCancelAndHold),
        ratio: makeParam(4, withCancelAndHold),
        attack: makeParam(0.003, withCancelAndHold),
        release: makeParam(0.1, withCancelAndHold),
      })
    ),
    createWaveShaper: jest.fn(() => makeNode({ curve: null, oversample: 'none' })),
    createStereoPanner: jest.fn(() => makeNode({ pan: makeParam(0, withCancelAndHold) })),
    createAnalyser: jest.fn(() =>
      makeNode({
        fftSize: 256,
        smoothingTimeConstant: 0.8,
        getFloatTimeDomainData: jest.fn(),
      })
    ),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((_ch: number, len: number, sr: number) => {
      const data = new Float32Array(len);
      return {
        length: len,
        sampleRate: sr,
        numberOfChannels: 1,
        getChannelData: () => data,
      };
    }),
  };

  const suspendMock = jest.fn(async () => {
    ctxObj.state = 'suspended';
  });
  const resumeMock = jest.fn(() => {
    if (autoResolveResume) {
      ctxObj.state = 'running';
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      pendingResumeResolve = () => {
        ctxObj.state = 'running';
        resolve();
      };
    });
  });
  ctxObj.suspend = suspendMock;
  ctxObj.resume = resumeMock;

  return {
    ctx: ctxObj as unknown as AudioContext & { currentTime: number; state: AudioContextState },
    sources,
    gains,
    resumeMock,
    suspendMock,
    resolveResume: () => {
      const fn = pendingResumeResolve;
      pendingResumeResolve = null;
      fn?.();
    },
  };
}

describe('Phase-B Audio & Music Regressions (#84 #21–#26)', () => {
  beforeEach(() => {
    __setAppActiveForTests(true);
    setMusicEnabled(true);
    setSfxEnabled(true);
    ambience.stop();
    band.stop();
    resetAudioConfigForTests();
  });

  afterEach(() => {
    jest.useRealTimers();
    __setAppActiveForTests(true);
    setMusicEnabled(true);
    setSfxEnabled(true);
    ambience.stop();
    band.stop();
    resetAudioConfigForTests();
  });

  it('[#21] re-arms armDyingFlush for staggered dyingVoices, lookahead stealVoice delays, and useContext restore', () => {
    jest.useFakeTimers();
    const spy = makeSpyLiveContext();
    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      wire: (ctx: BaseAudioContext) => void;
      dyingVoices: { disconnectAt: number; outNode: AudioNode | null }[];
      dyingTimer: ReturnType<typeof setTimeout> | null;
      stealVoice: (victim: {
        at: number;
        end: number;
        priority: number;
        gain: GainNode | null;
        outNode: AudioNode | null;
        sources: AudioScheduledSourceNode[];
      }, at: number) => void;
      pruneFinishedVoices: () => void;
    };

    const prevLive = c.live;
    const prevCtx = c.ctx;
    try {
      c.live = spy.ctx;
      c.wire(spy.ctx);

      const earlyNode = { disconnect: jest.fn() } as unknown as AudioNode;
      const lateNode = { disconnect: jest.fn() } as unknown as AudioNode;

      // 1. Staggered dying voices: early expires at t=10.03, late expires at t=10.60 via lookahead stealVoice
      c.dyingVoices.push({ disconnectAt: 10.03, outNode: earlyNode });
      c.stealVoice(
        { at: 10.0, end: 11.0, priority: 0, gain: null, outNode: lateNode, sources: [] },
        10.57
      );
      expect(c.dyingVoices).toHaveLength(2);
      expect(c.dyingTimer).not.toBeNull();

      // Advance clock past earlyNode only (t=10.05) -> flush disconnects earlyNode AND re-arms timer for lateNode!
      spy.ctx.currentTime = 10.05;
      c.pruneFinishedVoices();
      expect((earlyNode.disconnect as jest.Mock)).toHaveBeenCalledTimes(1);
      expect((lateNode.disconnect as jest.Mock)).not.toHaveBeenCalled();
      expect(c.dyingVoices).toHaveLength(1);
      expect(c.dyingTimer).not.toBeNull();

      // Advance clock past lateNode (t=10.65) and fire re-armed timer -> lateNode disconnects cleanly!
      spy.ctx.currentTime = 10.65;
      jest.advanceTimersByTime(700);
      expect((lateNode.disconnect as jest.Mock)).toHaveBeenCalledTimes(1);
      expect(c.dyingVoices).toHaveLength(0);

      // 2. Lookahead stealVoice alone computes delay from disconnectAt - now (not hardcoded 43ms)
      const lookaheadNode = { disconnect: jest.fn() } as unknown as AudioNode;
      spy.ctx.currentTime = 12.0;
      c.stealVoice(
        { at: 12.0, end: 13.0, priority: 0, gain: null, outNode: lookaheadNode, sources: [] },
        12.4
      );
      expect(c.dyingVoices).toHaveLength(1);
      // At +50ms (12.05), timer should NOT have fired prematurely and dropped the entry un-rearmed
      spy.ctx.currentTime = 12.05;
      jest.advanceTimersByTime(50);
      expect((lookaheadNode.disconnect as jest.Mock)).not.toHaveBeenCalled();
      // Once time passes 12.43 and timer runs, lookaheadNode disconnects cleanly
      spy.ctx.currentTime = 12.5;
      jest.advanceTimersByTime(500);
      expect((lookaheadNode.disconnect as jest.Mock)).toHaveBeenCalledTimes(1);
      expect(c.dyingVoices).toHaveLength(0);

      // 3. useContext restore re-arms dyingTimer using min(disconnectAt) - now for restored dyingVoices
      const restoredNode = { disconnect: jest.fn() } as unknown as AudioNode;
      spy.ctx.currentTime = 15.0;
      c.dyingVoices.push({ disconnectAt: 15.3, outNode: restoredNode });
      const offlineSpy = makeSpyLiveContext();
      const restore = chip.useContext(offlineSpy.ctx);
      restore();
      expect(c.dyingTimer).not.toBeNull();
      spy.ctx.currentTime = 15.4;
      jest.advanceTimersByTime(400);
      expect((restoredNode.disconnect as jest.Mock)).toHaveBeenCalledTimes(1);
      expect(c.dyingVoices).toHaveLength(0);
    } finally {
      if (c.dyingTimer) {
        clearTimeout(c.dyingTimer);
        c.dyingTimer = null;
      }
      c.dyingVoices = [];
      c.live = prevLive;
      c.ctx = prevCtx;
    }
  });

  it('[#22] Chip.reserveVoice uses sweep-line peak concurrency so sustained chord pads are not dropped across sequential short voices', () => {
    const spy = makeSpyLiveContext();
    const restore = chip.useContext(spy.ctx);
    const c = chip as unknown as {
      voices: {
        at: number;
        end: number;
        priority: number;
        bus?: 'music' | 'sfx';
        gain: GainNode | null;
        outNode: AudioNode | null;
        sources: AudioScheduledSourceNode[];
      }[];
      reserveVoice: (
        at: number,
        end: number,
        priority: 0 | 1 | 2,
        soft?: boolean,
        sfxTier?: 'S' | 'A' | 'B' | 'C',
        bus?: 'music' | 'sfx'
      ) => unknown;
    };

    try {
      spy.ctx.currentTime = 0;
      // 64 sequential non-overlapping 40ms voices across [0.00, 2.56] (peak concurrency = 1!)
      c.voices = [];
      for (let i = 0; i < 64; i++) {
        c.voices.push({
          at: i * 0.04,
          end: (i + 1) * 0.04,
          priority: 2,
          bus: 'sfx',
          gain: null,
          outNode: null,
          sources: [],
        });
      }

      // Sustained 2.4s chord pad (priority = 1) touching all 60+ sequential notes MUST be reserved (not dropped!)
      const pad = c.reserveVoice(0.0, 2.4, 1, false, undefined, 'music');
      expect(pad).not.toBeNull();

      // Conversely, 56 truly simultaneous priority-2 voices at t = 5.0..6.0 MUST cap a priority-1 pad at t = 5.2..6.0
      c.voices = [];
      for (let i = 0; i < 56; i++) {
        c.voices.push({
          at: 5.0,
          end: 6.0,
          priority: 2,
          bus: 'sfx',
          gain: null,
          outNode: null,
          sources: [],
        });
      }
      const blocked = c.reserveVoice(5.2, 6.0, 1, false, undefined, 'music');
      expect(blocked).toBeNull();
    } finally {
      restore();
    }
  });

  it('[#25] Chip.duck() and Chip.duckSfx() anchor setValueAtTime when cancelAndHoldAtTime is unavailable (Firefox)', () => {
    const spy = makeSpyLiveContext({ withCancelAndHold: false });
    const restore = chip.useContext(spy.ctx);
    const c = chip as unknown as {
      duckGain: { gain: SpyParam } | null;
      sfxDuckGain: { gain: SpyParam } | null;
      ambienceDuckGain: { gain: SpyParam } | null;
    };
    try {
      spy.ctx.currentTime = 2.0;
      c.duckGain!.gain.value = 0.72;
      c.sfxDuckGain!.gain.value = 0.65;
      c.ambienceDuckGain!.gain.value = 0.55;

      chip.duck(0.6, 2.05, 0.4);
      expect(c.duckGain!.gain.cancelScheduledValues).toHaveBeenCalled();
      expect(c.duckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.72, 2.05);

      chip.duckSfx(0.65, 2.05, 0.35);
      expect(c.sfxDuckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.65, 2.05);
      expect(c.ambienceDuckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.55, 2.05);
    } finally {
      restore();
    }
  });

  it('[#23] Band.schedule catches missed bar downbeats right at step 16 (applying pendingSong, startBar, and catchup pad) and respects introStepsLeft', () => {
    const spy = makeSpyLiveContext();
    const restore = chip.useContext(spy.ctx);
    const b = band as unknown as {
      arr: unknown;
      bpm: number;
      step: number;
      nextTime: number;
      introStepsLeft: number;
      pendingSong: string | null;
      playingSong: string | null;
      heat: Map<string, number>;
      schedule: () => void;
      startBar: (bar: number) => void;
      playCatchupPadForCurrentBar: () => void;
    };
    try {
      band.play('meadow');
      const startBarSpy = jest.spyOn(b, 'startBar');
      const catchupSpy = jest.spyOn(b, 'playCatchupPadForCurrentBar');

      // Case 1: Stall right on bar line (`step === 16`, just after step 15 played) skipping 3 steps -> step 19
      b.bpm = 120; // sd = 0.125s
      b.introStepsLeft = 0;
      b.step = 16;
      b.nextTime = 10.0;
      b.pendingSong = 'synth-meadow';
      b.heat.set('blast-powder', 1.0);
      spy.ctx.currentTime = 10.30; // missed = ceil((10.345 - 10.0) / 0.125) = 3 -> lands on step 19

      b.schedule();

      expect(b.pendingSong).toBeNull();
      expect(b.playingSong).toBe('synth-meadow');
      expect(startBarSpy).toHaveBeenCalledWith(1);
      expect(catchupSpy).toHaveBeenCalledTimes(1);
      // Heat decayed because startBar(1) ran
      expect(b.heat.get('blast-powder')!).toBeLessThan(1.0);

      // Case 2: Stall while introStepsLeft > 0 consumes intro steps without advancing this.step or firing catchup pad
      startBarSpy.mockClear();
      catchupSpy.mockClear();
      b.bpm = 120;
      b.introStepsLeft = 8;
      b.step = 0;
      b.nextTime = 20.0;
      spy.ctx.currentTime = 20.30; // missed = 3 <= introStepsLeft (8)

      b.schedule();

      expect(b.introStepsLeft).toBeLessThan(8);
      expect(catchupSpy).not.toHaveBeenCalled();

      startBarSpy.mockRestore();
      catchupSpy.mockRestore();
    } finally {
      band.stop();
      restore();
    }
  });

  it('[#24] subscribeAppActive tears down ambience synchronously before suspend and starts only ONE bed after ctx.resume() resolves', async () => {
    const spy = makeSpyLiveContext({ autoResolveResume: false });
    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      wire: (ctx: BaseAudioContext) => void;
    };
    const prevLive = c.live;
    const prevCtx = c.ctx;
    try {
      c.live = spy.ctx;
      c.wire(spy.ctx);

      ambience.setBiome('meadow');
      expect(ambience.isPlaying).toBe(true);
      const firstBedSources = [...spy.sources];
      expect(firstBedSources.length).toBeGreaterThanOrEqual(2);

      // Backgrounding while ctx.state === 'running' must IMMEDIATELY stop & disconnect nodes synchronously before ctx suspends!
      __setAppActiveForTests(false);
      expect(ambience.isPlaying).toBe(false);
      expect(spy.suspendMock).toHaveBeenCalledTimes(1);
      for (const src of firstBedSources) {
        // Immediate stop() called with 0 args (no deferred stopAt waiting on a frozen AudioContext!)
        expect(src.stop).toHaveBeenCalledWith();
        expect(src.disconnect).toHaveBeenCalled();
      }

      const sourceCountAfterSuspend = spy.sources.length;

      // Returning to foreground while ctx is still 'suspended' must NOT start a bed until ctx.resume() resolves!
      __setAppActiveForTests(true);
      expect(spy.resumeMock).toHaveBeenCalledTimes(1);
      expect(ambience.isPlaying).toBe(false);
      expect(spy.sources.length).toBe(sourceCountAfterSuspend);

      // Once ctx.resume() resolves, exactly ONE fresh ambience bed starts!
      spy.resolveResume();
      await Promise.resolve();
      await Promise.resolve();

      expect(ambience.isPlaying).toBe(true);
      expect(spy.sources.length - sourceCountAfterSuspend).toBe(firstBedSources.length);
    } finally {
      ambience.stop();
      c.live = prevLive;
      c.ctx = prevCtx;
    }
  });

  it('[#26] Audio Studio CuesTab header reflects all 14 playable fighter voices', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '..', 'src', 'components', 'audio-studio', 'CuesTab.tsx'),
      'utf8'
    );
    expect(src).toContain('Fighter Voices (14 Characters)');
    expect(src).not.toContain('Fighter Voices (6 Characters)');
  });

  it('[#27] Title music starts immediately on Web when browser permits autoplay (hasBeenActive=false, ctx.state=running)', () => {
    const origOS = Platform.OS;
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
      navigator?: { userActivation?: { hasBeenActive?: boolean } };
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;
    const origNav = g.navigator;

    const spy = makeSpyLiveContext();
    spy.ctx.state = 'running';
    class RunningWebAudioContext {
      constructor() {
        return spy.ctx as unknown as RunningWebAudioContext;
      }
    }

    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      gestureUnlocked: boolean;
      autoplayBlocked: boolean;
      lastAwaitingGesture: boolean;
    };
    const prev = { ...c };
    c.live = null;
    c.ctx = null;
    c.gestureUnlocked = false;
    c.autoplayBlocked = false;
    c.lastAwaitingGesture = false;

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    g.AudioContext = RunningWebAudioContext;
    if (g.window) g.window.AudioContext = RunningWebAudioContext;
    Object.defineProperty(globalThis, 'navigator', {
      value: { userActivation: { hasBeenActive: false } },
      configurable: true,
    });

    try {
      band.playScreenMusic('title');
      expect(band.current).toBe('title');
      expect(band.isPlaying).toBe(true);
      expect(isAudioAwaitingGesture()).toBe(false);
      expect(probeAutoplay()).toBe(true);
    } finally {
      band.stop();
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      c.live = prev.live;
      c.ctx = prev.ctx;
      c.gestureUnlocked = prev.gestureUnlocked;
      c.autoplayBlocked = prev.autoplayBlocked;
      c.lastAwaitingGesture = prev.lastAwaitingGesture;
    }
  });

  it('[#28] unlockAudio() starts pending title music even when ctx is already running and reacts to async statechange', () => {
    const origOS = Platform.OS;
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
      navigator?: { userActivation?: { hasBeenActive?: boolean } };
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;
    const origNav = g.navigator;

    const spy = makeSpyLiveContext({ autoResolveResume: false });
    const stateListeners: (() => void)[] = [];
    (spy.ctx as unknown as { addEventListener: (ev: string, fn: () => void) => void }).addEventListener = (
      ev: string,
      fn: () => void
    ) => {
      if (ev === 'statechange') stateListeners.push(fn);
    };
    spy.ctx.state = 'suspended';

    class SuspendedWebAudioContext {
      constructor() {
        return spy.ctx as unknown as SuspendedWebAudioContext;
      }
    }

    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      gestureUnlocked: boolean;
      autoplayBlocked: boolean;
      lastAwaitingGesture: boolean;
    };
    const prev = { ...c };
    c.live = null;
    c.ctx = null;
    c.gestureUnlocked = false;
    c.autoplayBlocked = false;
    c.lastAwaitingGesture = false;

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    g.AudioContext = SuspendedWebAudioContext;
    if (g.window) g.window.AudioContext = SuspendedWebAudioContext;
    Object.defineProperty(globalThis, 'navigator', {
      value: { userActivation: { hasBeenActive: false } },
      configurable: true,
    });

    const unlockNotifications = jest.fn();
    const unsub = subscribeAudioUnlock(unlockNotifications);

    try {
      // 1. Blocked on load -> awaits gesture, band not playing yet
      band.playScreenMusic('title');
      expect(band.current).toBe('title');
      expect(band.isPlaying).toBe(false);
      expect(isAudioAwaitingGesture()).toBe(true);

      // 2. Async WebKit statechange transitions context to running -> automatically starts title music!
      spy.ctx.state = 'running';
      stateListeners.forEach((fn) => fn());
      expect(band.isPlaying).toBe(true);
      expect(isAudioAwaitingGesture()).toBe(false);
      expect(unlockNotifications).toHaveBeenCalled();

      // 3. If band was halted while ctx is running, calling unlockAudio() directly restarts band.play('title')!
      band.halt();
      expect(band.isPlaying).toBe(false);
      expect(band.current).toBe('title');
      unlockAudio();
      expect(band.isPlaying).toBe(true);
    } finally {
      unsub();
      band.stop();
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      c.live = prev.live;
      c.ctx = prev.ctx;
      c.gestureUnlocked = prev.gestureUnlocked;
      c.autoplayBlocked = prev.autoplayBlocked;
      c.lastAwaitingGesture = prev.lastAwaitingGesture;
    }
  });

  it('[#29] iOS & macOS Safari gesture unlock: pointerup never suppresses touchend, mouseup, or click and detaches listeners once running', async () => {
    const runSequence = async (
      validUnlockEvent: 'touchend' | 'mouseup' | 'click',
      sequence: readonly string[]
    ) => {
      const g = globalThis as unknown as {
        window?: Record<string, unknown>;
        document?: Record<string, unknown>;
        navigator?: Record<string, unknown>;
      };
      const origWin = g.window;
      const origDoc = g.document;
      const origNav = g.navigator;

      const docListeners = new Map<string, Set<() => void>>();
      const fakeDoc = {
        visibilityState: 'visible',
        addEventListener: jest.fn((ev: string, fn: () => void) => {
          if (!docListeners.has(ev)) docListeners.set(ev, new Set());
          docListeners.get(ev)!.add(fn);
        }),
        removeEventListener: jest.fn((ev: string, fn: () => void) => {
          docListeners.get(ev)?.delete(fn);
        }),
      };

      let activeEvent: string | null = null;
      const spy = makeSpyLiveContext({ autoResolveResume: false });
      spy.ctx.state = 'suspended';
      const stateListeners: (() => void)[] = [];
      (spy.ctx as unknown as { addEventListener: (ev: string, fn: () => void) => void }).addEventListener = (
        ev: string,
        fn: () => void
      ) => {
        if (ev === 'statechange') stateListeners.push(fn);
      };
      const resumeEvents: (string | null)[] = [];
      spy.ctx.resume = jest.fn(() => {
        resumeEvents.push(activeEvent);
        if (activeEvent === validUnlockEvent) {
          spy.ctx.state = 'running';
          stateListeners.forEach((fn) => fn());
          return Promise.resolve();
        }
        return new Promise<void>(() => {
          // Stays suspended when browser rejects non-activation event (e.g. pointerdown/pointerup on WebKit)
        });
      });

      class StrictWebKitAudioContext {
        constructor() {
          return spy.ctx as unknown as StrictWebKitAudioContext;
        }
      }

      g.document = fakeDoc;
      g.window = {
        AudioContext: StrictWebKitAudioContext,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      };
      Object.defineProperty(globalThis, 'navigator', {
        value: { userActivation: { hasBeenActive: false, isActive: false } },
        configurable: true,
      });

      try {
        await new Promise<void>((resolve, reject) => {
          jest.isolateModules(() => {
            const rn = require('react-native');
            const origOS = rn.Platform.OS;
            Object.defineProperty(rn.Platform, 'OS', { value: 'web', configurable: true });
            const restoreOS = () => {
              Object.defineProperty(rn.Platform, 'OS', { value: origOS, configurable: true });
            };
            try {
              const audio = require('@/audio') as typeof import('@/audio');
              const { chip: isoChip } = require('@/audio/chip') as typeof import('@/audio/chip');
              audio.probeAutoplay();
              audio.band.playScreenMusic('title');
              expect(audio.band.isPlaying).toBe(false);
              expect(audio.isAudioAwaitingGesture()).toBe(true);

              for (const ev of sequence) {
                activeEvent = ev;
                const set = docListeners.get(ev);
                if (set) {
                  for (const fn of [...set]) fn();
                }
                activeEvent = null;
              }

              Promise.resolve()
                .then(() => Promise.resolve())
                .then(() => {
                  expect(resumeEvents).toContain(validUnlockEvent);
                  expect(spy.ctx.state).toBe('running');
                  expect(audio.band.isPlaying).toBe(true);
                  expect(audio.isAudioAwaitingGesture()).toBe(false);
                  // Once running, all gesture listeners are detached for zero per-tap overhead
                  for (const ev of ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click', 'keydown']) {
                    expect(docListeners.get(ev)?.size ?? 0).toBe(0);
                  }
                  audio.band.stop();
                  isoChip.suspend();
                  restoreOS();
                  resolve();
                })
                .catch((err) => {
                  audio.band.stop();
                  isoChip.suspend();
                  restoreOS();
                  reject(err);
                });
            } catch (err) {
              restoreOS();
              reject(err);
            }
          });
        });
      } finally {
        g.window = origWin;
        g.document = origDoc;
        Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      }
    };

    // Authentic iOS Safari touch tap sequence: pointerup fires BEFORE touchend & click
    await runSequence('touchend', ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'mousedown', 'mouseup', 'click']);
    // Authentic macOS Safari mouse click sequence: pointerup fires BEFORE mouseup & click
    await runSequence('mouseup', ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
    // Fallback where only click unlocks Web Audio
    await runSequence('click', ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  });

  it('[#30] Unmuting Music after all-muted suspend restarts pending music even when gestureUnlocked is already true', async () => {
    const origOS = Platform.OS;
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
      navigator?: { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } };
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;
    const origNav = g.navigator;

    const spy = makeSpyLiveContext({ autoResolveResume: false });
    const stateListeners: (() => void)[] = [];
    (spy.ctx as unknown as { addEventListener: (ev: string, fn: () => void) => void }).addEventListener = (
      ev: string,
      fn: () => void
    ) => {
      if (ev === 'statechange') stateListeners.push(fn);
    };
    spy.ctx.state = 'running';

    class ResumableWebAudioContext {
      constructor() {
        return spy.ctx as unknown as ResumableWebAudioContext;
      }
    }

    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      gestureUnlocked: boolean;
      autoplayBlocked: boolean;
      lastAwaitingGesture: boolean;
      lastLiveState: string | null;
    };
    const prev = { ...c };
    c.live = null;
    c.ctx = null;
    c.gestureUnlocked = false;
    c.autoplayBlocked = false;
    c.lastAwaitingGesture = false;
    c.lastLiveState = null;

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    g.AudioContext = ResumableWebAudioContext;
    if (g.window) g.window.AudioContext = ResumableWebAudioContext;
    Object.defineProperty(globalThis, 'navigator', {
      value: { userActivation: { hasBeenActive: true, isActive: false } },
      configurable: true,
    });

    try {
      // 1. Music starts running normally (gestureUnlocked becomes true)
      band.playScreenMusic('title');
      expect(band.isPlaying).toBe(true);
      expect(c.gestureUnlocked).toBe(true);

      // 2. Player mutes both Music and SFX -> chip.suspend() suspends AudioContext
      setMusicEnabled(false);
      setSfxEnabled(false);
      await Promise.resolve();
      expect(spy.ctx.state).toBe('suspended');
      expect(band.isPlaying).toBe(false);
      expect(band.current).toBe('title');

      // 3. Player turns Music back ON -> ctx resumes asynchronously; music MUST restart even though gestureUnlocked was already true!
      setMusicEnabled(true);
      expect(spy.resumeMock).toHaveBeenCalled();
      spy.resolveResume();
      stateListeners.forEach((fn) => fn());
      await Promise.resolve();
      await Promise.resolve();

      expect(spy.ctx.state).toBe('running');
      expect(band.isPlaying).toBe(true);
      expect(band.current).toBe('title');
    } finally {
      band.stop();
      setMusicEnabled(true);
      setSfxEnabled(true);
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      c.live = prev.live;
      c.ctx = prev.ctx;
      c.gestureUnlocked = prev.gestureUnlocked;
      c.autoplayBlocked = prev.autoplayBlocked;
      c.lastAwaitingGesture = prev.lastAwaitingGesture;
      c.lastLiveState = prev.lastLiveState;
    }
  });

  it('[#31] initAudio() on Web probes autoplay without calling pre-gesture resume() even when navigator.userActivation is absent', async () => {
    const origOS = Platform.OS;
    const g = globalThis as unknown as {
      AudioContext?: unknown;
      window?: { AudioContext?: unknown };
      navigator?: Record<string, unknown>;
    };
    const origCtor = g.AudioContext;
    const origWinCtor = g.window?.AudioContext;
    const origNav = g.navigator;

    const spy = makeSpyLiveContext({ autoResolveResume: false });
    spy.ctx.state = 'suspended';

    class SuspendedSafariContext {
      constructor() {
        return spy.ctx as unknown as SuspendedSafariContext;
      }
    }

    const c = chip as unknown as {
      live: AudioContext | null;
      ctx: BaseAudioContext | null;
      gestureUnlocked: boolean;
      autoplayBlocked: boolean;
      lastAwaitingGesture: boolean;
      lastLiveState: string | null;
    };
    const prev = { ...c };
    c.live = null;
    c.ctx = null;
    c.gestureUnlocked = false;
    c.autoplayBlocked = false;
    c.lastAwaitingGesture = false;
    c.lastLiveState = null;

    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    g.AudioContext = SuspendedSafariContext;
    if (g.window) g.window.AudioContext = SuspendedSafariContext;
    Object.defineProperty(globalThis, 'navigator', {
      value: {}, // No navigator.userActivation (older Safari / WebKit)
      configurable: true,
    });

    try {
      const { initAudio } = jest.requireActual('@/utils/sounds') as typeof import('@/utils/sounds');
      await initAudio();
      expect(spy.resumeMock).not.toHaveBeenCalled();
      expect(isAudioAwaitingGesture()).toBe(true);
    } finally {
      chip.suspend();
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      g.AudioContext = origCtor;
      if (g.window) g.window.AudioContext = origWinCtor;
      Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
      c.live = prev.live;
      c.ctx = prev.ctx;
      c.gestureUnlocked = prev.gestureUnlocked;
      c.autoplayBlocked = prev.autoplayBlocked;
      c.lastAwaitingGesture = prev.lastAwaitingGesture;
      c.lastLiveState = prev.lastLiveState;
    }
  });
});
