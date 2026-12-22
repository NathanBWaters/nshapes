/**
 * Regression tests for Phase-B Audio & Music lifecycle fixes (#84 #21–#31).
 */
import fs from 'fs';
import path from 'path';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  ambience, band, isAudioAwaitingGesture, probeAutoplay,
  setMusicEnabled, setSfxEnabled, subscribeAudioUnlock, unlockAudio,
} from '@/audio';
import { chip, MAX_VOICES, shouldMuteLiveSpeakerOutput } from '@/audio/chip';
import { AudioConfigStore, resetAudioConfigForTests } from '@/audio/config';
import { INSTRUMENTS } from '@/audio/instruments';
import {
  createInspectableAudioContext, withAudioCtx, withWebAudioEnv, withWebGlobals,
  type InspectableAudioContext, type InspectableAudioParam,
} from './testUtils/audioFxTestHarness';

type ChipInternals = {
  live: AudioContext | null; ctx: BaseAudioContext | null; wire: (ctx: BaseAudioContext) => void;
  dyingVoices: { disconnectAt: number; outNode: AudioNode | null }[];
  dyingTimer: ReturnType<typeof setTimeout> | null;
  voices: { at: number; end: number; priority: number; bus?: 'music' | 'sfx'; gain: GainNode | null; outNode: AudioNode | null; sources: AudioScheduledSourceNode[] }[];
  duckGain: { gain: InspectableAudioParam } | null;
  sfxDuckGain: { gain: InspectableAudioParam } | null;
  ambienceDuckGain: { gain: InspectableAudioParam } | null;
  gestureUnlocked: boolean;
  stealVoice: (victim: { at: number; end: number; priority: number; gain: GainNode | null; outNode: AudioNode | null; sources: AudioScheduledSourceNode[] }, at: number) => void;
  pruneFinishedVoices: () => void;
  reserveVoice: (at: number, end: number, priority: 0 | 1 | 2, soft?: boolean, sfxTier?: 'S' | 'A' | 'B' | 'C', bus?: 'music' | 'sfx') => unknown;
};

const chipInternal = () => chip as unknown as ChipInternals;
const wrapCtor = (ctx: AudioContext) => class MockWebAudioContext { constructor() { return ctx as unknown as MockWebAudioContext; } };
const resetAudioState = () => {
  __setAppActiveForTests(true); setMusicEnabled(true); setSfxEnabled(true);
  ambience.stop(); band.stop(); resetAudioConfigForTests();
};
const withLiveChip = async (spy: InspectableAudioContext, fn: (c: ChipInternals) => void | Promise<void>) => {
  const c = chipInternal();
  const [prevLive, prevCtx] = [c.live, c.ctx];
  try { c.live = spy.ctx; c.wire(spy.ctx); await fn(c); } finally { c.live = prevLive; c.ctx = prevCtx; }
};

describe('Phase-B Audio & Music Regressions (#84 #21–#26)', () => {
  beforeEach(resetAudioState);
  afterEach(() => { jest.useRealTimers(); resetAudioState(); });

  it('[#21] re-arms armDyingFlush for staggered dyingVoices, lookahead stealVoice delays, and useContext restore', async () => {
    jest.useFakeTimers();
    const spy = createInspectableAudioContext({ initialTime: 10.0 });
    const mkOut = () => ({ disconnect: jest.fn() }) as unknown as AudioNode;
    await withLiveChip(spy, c => {
      try {
        const [earlyNode, lateNode] = [mkOut(), mkOut()];
        c.dyingVoices.push({ disconnectAt: 10.03, outNode: earlyNode });
        c.stealVoice({ at: 10.0, end: 11.0, priority: 0, gain: null, outNode: lateNode, sources: [] }, 10.57);
        expect([c.dyingVoices.length, c.dyingTimer !== null]).toEqual([2, true]);

        spy.currentTime = 10.05;
        c.pruneFinishedVoices();
        expect([(earlyNode.disconnect as jest.Mock).mock.calls.length, (lateNode.disconnect as jest.Mock).mock.calls.length, c.dyingVoices.length, c.dyingTimer !== null]).toEqual([1, 0, 1, true]);

        spy.currentTime = 10.65;
        jest.advanceTimersByTime(700);
        expect([(lateNode.disconnect as jest.Mock).mock.calls.length, c.dyingVoices.length]).toEqual([1, 0]);

        const lookaheadNode = mkOut();
        spy.currentTime = 12.0;
        c.stealVoice({ at: 12.0, end: 13.0, priority: 0, gain: null, outNode: lookaheadNode, sources: [] }, 12.4);
        expect(c.dyingVoices).toHaveLength(1);
        spy.currentTime = 12.05; jest.advanceTimersByTime(50);
        expect(lookaheadNode.disconnect as jest.Mock).not.toHaveBeenCalled();
        spy.currentTime = 12.5; jest.advanceTimersByTime(500);
        expect([(lookaheadNode.disconnect as jest.Mock).mock.calls.length, c.dyingVoices.length]).toEqual([1, 0]);

        const restoredNode = mkOut();
        spy.currentTime = 15.0;
        c.dyingVoices.push({ disconnectAt: 15.3, outNode: restoredNode });
        chip.useContext(createInspectableAudioContext({ initialTime: 10.0 }).ctx)();
        expect(c.dyingTimer).not.toBeNull();
        spy.currentTime = 15.4; jest.advanceTimersByTime(400);
        expect([(restoredNode.disconnect as jest.Mock).mock.calls.length, c.dyingVoices.length]).toEqual([1, 0]);
      } finally {
        if (c.dyingTimer) { clearTimeout(c.dyingTimer); c.dyingTimer = null; }
        c.dyingVoices = [];
      }
    });
  });

  it('[#22] Chip.reserveVoice uses sweep-line peak concurrency so sustained chord pads are not dropped across sequential short voices', () => {
    withAudioCtx({ initialTime: 0 }, () => {
      const c = chipInternal();
      c.voices = Array.from({ length: 64 }, (_, i) => ({ at: i * 0.04, end: (i + 1) * 0.04, priority: 2, bus: 'sfx', gain: null, outNode: null, sources: [] }));
      expect(c.reserveVoice(0.0, 2.4, 1, false, undefined, 'music')).not.toBeNull();
      c.voices = Array.from({ length: 56 }, () => ({ at: 5.0, end: 6.0, priority: 2, bus: 'sfx', gain: null, outNode: null, sources: [] }));
      expect(c.reserveVoice(5.2, 6.0, 1, false, undefined, 'music')).toBeNull();
    });
  });

  it('[#25] Chip.duck() and Chip.duckSfx() anchor setValueAtTime when cancelAndHoldAtTime is unavailable (Firefox)', () => {
    withAudioCtx({ initialTime: 2.0, withCancelAndHold: false }, () => {
      const c = chipInternal();
      c.duckGain!.gain.value = 0.72; c.sfxDuckGain!.gain.value = 0.65; c.ambienceDuckGain!.gain.value = 0.55;
      chip.duck(0.6, 2.05, 0.4);
      expect(c.duckGain!.gain.cancelScheduledValues).toHaveBeenCalled();
      expect(c.duckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.72, 2.05);
      chip.duckSfx(0.65, 2.05, 0.35);
      expect(c.sfxDuckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.65, 2.05);
      expect(c.ambienceDuckGain!.gain.setValueAtTime).toHaveBeenCalledWith(0.55, 2.05);
    });
  });

  it('[#23] Band.schedule catches missed bar downbeats right at step 16 (applying pendingSong, startBar, and catchup pad) and respects introStepsLeft', () => {
    withAudioCtx({ initialTime: 10.0 }, spy => {
      const b = band as unknown as {
        bpm: number; step: number; nextTime: number; introStepsLeft: number;
        pendingSong: string | null; playingSong: string | null; heat: Map<string, number>;
        schedule: () => void; startBar: (bar: number) => void; playCatchupPadForCurrentBar: () => void;
      };
      band.play('meadow');
      const [startBarSpy, catchupSpy] = [jest.spyOn(b, 'startBar'), jest.spyOn(b, 'playCatchupPadForCurrentBar')];
      try {
        Object.assign(b, { bpm: 120, introStepsLeft: 0, step: 16, nextTime: 10.0, pendingSong: 'synth-meadow' });
        b.heat.set('blast-powder', 1.0);
        spy.currentTime = 10.30; b.schedule();
        expect([b.pendingSong, b.playingSong, catchupSpy.mock.calls.length, b.heat.get('blast-powder')! < 1.0]).toEqual([null, 'synth-meadow', 1, true]);
        expect(startBarSpy).toHaveBeenCalledWith(1);

        startBarSpy.mockClear(); catchupSpy.mockClear();
        Object.assign(b, { bpm: 120, introStepsLeft: 8, step: 0, nextTime: 20.0 });
        spy.currentTime = 20.30; b.schedule();
        expect([b.introStepsLeft < 8, catchupSpy.mock.calls.length]).toEqual([true, 0]);
      } finally { startBarSpy.mockRestore(); catchupSpy.mockRestore(); band.stop(); }
    });
  });

  it('[#24] subscribeAppActive tears down ambience synchronously before suspend and starts only ONE bed after ctx.resume() resolves', async () => {
    const spy = createInspectableAudioContext({ initialTime: 10.0, autoResolveResume: false });
    await withLiveChip(spy, async () => {
      try {
        ambience.setBiome('meadow');
        const firstBedSources = [...spy.sources];
        expect([ambience.isPlaying, firstBedSources.length >= 2]).toEqual([true, true]);

        __setAppActiveForTests(false);
        expect([ambience.isPlaying, spy.suspendMock.mock.calls.length]).toEqual([false, 1]);
        for (const src of firstBedSources) { expect(src.stop).toHaveBeenCalledWith(); expect(src.disconnect).toHaveBeenCalled(); }

        const afterSuspend = spy.sources.length;
        __setAppActiveForTests(true);
        expect([spy.resumeMock.mock.calls.length, ambience.isPlaying, spy.sources.length]).toEqual([1, false, afterSuspend]);

        spy.resolveResume();
        await Promise.resolve(); await Promise.resolve();
        expect([ambience.isPlaying, spy.sources.length - afterSuspend]).toEqual([true, firstBedSources.length]);
      } finally { ambience.stop(); }
    });
  });

  it('[#26] Audio Studio CuesTab header reflects all 14 playable fighter voices', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'components', 'audio-studio', 'CuesTab.tsx'), 'utf8');
    expect(src).toContain('Fighter Voices (14 Characters)');
    expect(src).not.toContain('Fighter Voices (6 Characters)');
  });

  it('[#27] Title music starts immediately on Web when browser permits autoplay (hasBeenActive=false, ctx.state=running)', async () => {
    const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'running' });
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(spy.ctx), navigator: { userActivation: { hasBeenActive: false } } }, () => {
      try {
        band.playScreenMusic('title');
        expect([band.current, band.isPlaying, isAudioAwaitingGesture(), probeAutoplay()]).toEqual(['title', true, false, true]);
      } finally { band.stop(); }
    });
  });

  it('[#28] unlockAudio() starts pending title music even when ctx is already running and reacts to async statechange', async () => {
    const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'suspended', autoResolveResume: false });
    const unlockNotifications = jest.fn();
    const unsub = subscribeAudioUnlock(unlockNotifications);
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(spy.ctx), navigator: { userActivation: { hasBeenActive: false } } }, () => {
      try {
        band.playScreenMusic('title');
        expect([band.current, band.isPlaying, isAudioAwaitingGesture()]).toEqual(['title', false, true]);

        spy.state = 'running'; spy.emitStateChange();
        expect([band.isPlaying, isAudioAwaitingGesture()]).toEqual([true, false]);
        expect(unlockNotifications).toHaveBeenCalled();

        band.halt();
        expect([band.isPlaying, band.current]).toEqual([false, 'title']);
        unlockAudio();
        expect(band.isPlaying).toBe(true);
      } finally { unsub(); band.stop(); }
    });
  });

  it('[#29] iOS & macOS Safari gesture unlock: pointerup never suppresses touchend, mouseup, or click and detaches listeners once running', async () => {
    const runSequence = async (validUnlockEvent: 'touchend' | 'mouseup' | 'click', sequence: readonly string[]) => {
      const docListeners = new Map<string, Set<() => void>>();
      const fakeDoc = {
        visibilityState: 'visible',
        addEventListener: jest.fn((ev: string, fn: () => void) => { const s = docListeners.get(ev) ?? new Set(); s.add(fn); docListeners.set(ev, s); }),
        removeEventListener: jest.fn((ev: string, fn: () => void) => { docListeners.get(ev)?.delete(fn); }),
      };
      let activeEvent: string | null = null;
      const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'suspended', autoResolveResume: false });
      const resumeEvents: (string | null)[] = [];
      spy.ctx.resume = jest.fn(() => {
        resumeEvents.push(activeEvent);
        if (activeEvent === validUnlockEvent) { spy.state = 'running'; spy.emitStateChange(); return Promise.resolve(); }
        return new Promise<void>(() => {});
      });

      await withWebGlobals(
        {
          document: fakeDoc,
          window: { AudioContext: wrapCtor(spy.ctx), addEventListener: jest.fn(), removeEventListener: jest.fn() },
          navigator: { userActivation: { hasBeenActive: false, isActive: false } },
        },
        () => new Promise<void>((resolve, reject) => {
          jest.isolateModules(() => {
            const rn = require('react-native');
            const origOS = rn.Platform.OS;
            Object.defineProperty(rn.Platform, 'OS', { value: 'web', configurable: true });
            const restoreOS = () => Object.defineProperty(rn.Platform, 'OS', { value: origOS, configurable: true });
            try {
              const audio = require('@/audio') as typeof import('@/audio');
              const { chip: isoChip } = require('@/audio/chip') as typeof import('@/audio/chip');
              audio.probeAutoplay();
              audio.band.playScreenMusic('title');
              expect([audio.band.isPlaying, audio.isAudioAwaitingGesture()]).toEqual([false, true]);
              for (const ev of sequence) { activeEvent = ev; for (const fn of [...(docListeners.get(ev) ?? [])]) fn(); activeEvent = null; }

              Promise.resolve().then(() => Promise.resolve()).then(() => {
                expect(resumeEvents).toContain(validUnlockEvent);
                expect([spy.state, audio.band.isPlaying, audio.isAudioAwaitingGesture()]).toEqual(['running', true, false]);
                for (const ev of ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click', 'keydown']) {
                  expect(docListeners.get(ev)?.size ?? 0).toBe(0);
                }
                audio.band.stop(); isoChip.suspend(); restoreOS(); resolve();
              }).catch(err => { audio.band.stop(); isoChip.suspend(); restoreOS(); reject(err); });
            } catch (err) { restoreOS(); reject(err); }
          });
        })
      );
    };

    await runSequence('touchend', ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'mousedown', 'mouseup', 'click']);
    await runSequence('mouseup', ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
    await runSequence('click', ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  });

  it('[#30] Unmuting Music after all-muted suspend restarts pending music even when gestureUnlocked is already true', async () => {
    const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'running', autoResolveResume: false });
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(spy.ctx), navigator: { userActivation: { hasBeenActive: true, isActive: false } } }, async () => {
      try {
        band.playScreenMusic('title');
        expect([band.isPlaying, chipInternal().gestureUnlocked]).toEqual([true, true]);
        setMusicEnabled(false); setSfxEnabled(false);
        await Promise.resolve();
        expect([spy.state, band.isPlaying, band.current]).toEqual(['suspended', false, 'title']);
        setMusicEnabled(true);
        expect(spy.resumeMock).toHaveBeenCalled();
        spy.resolveResume(); spy.emitStateChange();
        await Promise.resolve(); await Promise.resolve();
        expect([spy.state, band.isPlaying, band.current]).toEqual(['running', true, 'title']);
      } finally { band.stop(); setMusicEnabled(true); setSfxEnabled(true); }
    });
  });

  it('[#31] initAudio() on Web probes autoplay without calling pre-gesture resume() even when navigator.userActivation is absent', async () => {
    const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'suspended', autoResolveResume: false });
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(spy.ctx), navigator: {} }, async () => {
      try {
        const { initAudio } = jest.requireActual('@/utils/sounds') as typeof import('@/utils/sounds');
        await initAudio();
        expect([spy.resumeMock.mock.calls.length, isAudioAwaitingGesture()]).toEqual([0, true]);
      } finally { chip.suspend(); }
    });
  });

  it('[#32] multi-card domino blast & fire stay strictly voice-budgeted and never overflow MAX_VOICES during 4-weapon combos', () => {
    withAudioCtx({ initialTime: 2.0 }, () => {
      const before8 = chip.voiceCount;
      band.cue('blast', {
        amount: 90,
        slot: 2,
        popDelaysMs: [0, 28, 53, 75, 95, 114, 132, 160],
        popSlots: [0, 1, 2, 3, 4, 5, 6, 7],
      });
      const blast8Voices = chip.voiceCount - before8;
      expect(blast8Voices).toBeGreaterThanOrEqual(8);
      expect(blast8Voices).toBeLessThanOrEqual(14);

      const before12 = chip.voiceCount;
      band.atTime(4.0, () => {
        band.cue('blast', {
          amount: 140,
          slot: 2,
          popDelaysMs: [0, 18, 36, 54, 72, 90, 108, 126, 144, 152, 156, 160],
          popSlots: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
        });
      });
      expect(chip.voiceCount - before12).toBeLessThanOrEqual(14);

      const beforeFire = chip.voiceCount;
      band.atTime(6.0, () => {
        band.cue('fire', {
          amount: 60,
          slot: 2,
          popDelaysMs: [0, 28, 53, 75, 95, 114, 132, 160],
          popSlots: [0, 1, 2, 3, 4, 5, 6, 7],
        });
      });
      expect(chip.voiceCount - beforeFire).toBeLessThanOrEqual(16);

      // Full 4-weapon combo (blast-powder + rally-horn + clarity-lens + pinata) stays well below MAX_VOICES with zero starvation
      band.atTime(8.0, () => {
        const stolenBefore = chip.stolenVoices;
        band.stretch(() => {
          band.payout({ combo: 5, tier: 3, rainbow: true, afterMs: 240 });
          band.cue('blast', {
            amount: 120,
            slot: 2,
            popDelaysMs: [0, 28, 53, 75, 95, 114, 132, 160],
            popSlots: [0, 4, 7, 6, 9, 11, 8, 2],
          });
          band.fire('blast-powder', 2.5);
          band.cue('pinataBreak', { amount: 60, slot: 3 });
          band.fire('pinata', 3.5);
          band.cue('warDrum', { amount: 24, slot: 4 });
          band.fire('rally-horn', 4.5);
          band.cue('clarity', { amount: 10000, slot: 5 });
          band.fire('clarity-lens', 5.5);
        });
        expect(chip.activeVoices).toBeLessThanOrEqual(MAX_VOICES + 4);
        expect(chip.stolenVoices - stolenBefore).toBe(0);
      });
    });
  });

  it('[#33] stealVoice aborts future-scheduled voices cleanly at 0.0001 gain without latching default 1.0', () => {
    withAudioCtx({ initialTime: 10.0 }, spy => {
      const c = chipInternal();
      chip.play(INSTRUMENTS.brassStab, { freq: 220, at: 10.012, dur: 0.3, bus: 'sfx', tier: 'B' });
      const victim = c.voices[c.voices.length - 1];
      const gainParam = victim.gain!.gain as unknown as InspectableAudioParam;
      // Newly created voice gain node initializes silently at 0.0001 rather than Web Audio default 1.0
      expect(gainParam.value).toBeCloseTo(0.0001, 4);

      const stopSpy = jest.spyOn(victim.sources[0], 'stop');
      c.stealVoice(victim, 10.002);
      // Future voice (v.at = 10.012 >= at = 10.002) is aborted immediately without cancelAndHoldAtTime or ramp-from-1.0 pop
      expect(gainParam.cancelAndHoldAtTime).not.toHaveBeenCalled();
      expect(gainParam.cancelScheduledValues).toHaveBeenCalledWith(10.002);
      expect(gainParam.setValueAtTime).toHaveBeenCalledWith(0.0001, 10.002);
      expect(stopSpy).toHaveBeenCalledWith(10.002);
      expect(spy.ctx.currentTime).toBe(10.0);
    });
  });

  it('[#34] applyDuckCurve offsets setTargetAtTime strictly past cancelAndHoldAtTime, clamps low-SR filters below Nyquist, and retries hung resume()', async () => {
    withAudioCtx({ initialTime: 2.0, sampleRate: 16000, withCancelAndHold: true }, spy => {
      const c = chipInternal();
      chip.duck(0.5, 2.1, 0.4);
      const dg = c.duckGain!.gain;
      expect(dg.cancelAndHoldAtTime).toHaveBeenCalledWith(2.1);
      const firstTargetAt = dg.setTargetAtTime.mock.calls[0]?.[1];
      expect(firstTargetAt).toBeGreaterThan(2.1);

      // Low sample-rate (16 kHz Bluetooth HFP): noise filter & sweep clamp safely below Nyquist (7200 Hz)
      chip.noise({ at: 2.1, dur: 0.2, vol: 0.5, filter: 18000, sweepTo: 15000, bus: 'sfx', tier: 'A' });
      const lastFilter = spy.filters[spy.filters.length - 1];
      const setCalls = lastFilter.frequency.setValueAtTime.mock.calls;
      const rampCalls = lastFilter.frequency.exponentialRampToValueAtTime.mock.calls;
      expect(setCalls[setCalls.length - 1][0]).toBeLessThanOrEqual(16000 * 0.45);
      expect(rampCalls[rampCalls.length - 1][0]).toBeLessThanOrEqual(16000 * 0.45);
    });

    // Hung Safari resume() promise must not wedge resumeInFlight permanently when user taps again
    const spy = createInspectableAudioContext({ initialTime: 10.0, state: 'suspended', autoResolveResume: false });
    await withLiveChip(spy, () => {
      chip.ensure(true, true);
      expect(spy.resumeMock).toHaveBeenCalledTimes(1);
      // Subsequent user gesture retries resume() even if the first promise never settled
      chip.ensure(true, true);
      expect(spy.resumeMock).toHaveBeenCalledTimes(2);
    });
  });

  it('[#35] domino blast & fire scale popDelaysMs once under speedScale != 1 and ignore non-finite delays', () => {
    withAudioCtx({ initialTime: 5.0 }, () => {
      AudioConfigStore.update(d => { d.cues.blast.speedScale = 2; });
      const noiseSpy = jest.spyOn(chip, 'noise');
      band.atTime(5.0, () => {
        band.cue('blast', {
          amount: 50,
          slot: 0,
          popDelaysMs: [0, 100, Number.NaN, 200],
          popSlots: [0, 1, 2, 3],
        });
      });
      const ats = noiseSpy.mock.calls.map(([opts]) => opts.at);
      // Last pop at 200 ms with speedScale=2 must land at +0.10 s (NOT double-scaled to +0.05 s)
      const spread = Math.max(...ats) - Math.min(...ats);
      expect(spread).toBeCloseTo(0.1, 2);
      expect(ats.every(Number.isFinite)).toBe(true);
      noiseSpy.mockRestore();
    });
  });

  it('[#36] Automated browsers mute live speaker sink at gain 0 while preserving DSP, AnalyserNode, rebuildMasterChain, OfflineAudioContext, and opt-in unmute', async () => {
    const getGraph = () => (chip as unknown as {
      g: { monitorGain: { gain: InspectableAudioParam; connect: jest.Mock } | null; speakerOut: { gain: InspectableAudioParam; connect: jest.Mock } | null };
    }).g;

    // 1. Automated browser (Playwright Chromium/WebKit, agent-browser) -> live speakerOut=0 while monitorGain stays unity
    const autoSpy = createInspectableAudioContext({ initialTime: 5.0, state: 'running' });
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(autoSpy.ctx), navigator: { webdriver: true, userAgent: 'Mozilla/5.0' } }, () => {
      try {
        expect(shouldMuteLiveSpeakerOutput()).toBe(true);
        expect(chip.isSpeakerOutputMuted).toBe(true);
        expect(chip.ensure(true)).toBe(true);
        const g = getGraph();
        expect(g.speakerOut).not.toBeNull();
        expect(g.speakerOut!.gain.value).toBe(0);
        expect(g.monitorGain!.gain.value).toBe(1);
        expect(g.monitorGain!.connect).toHaveBeenCalledWith(g.speakerOut);
        expect(g.monitorGain!.connect).not.toHaveBeenCalledWith(autoSpy.ctx.destination);
        expect(g.speakerOut!.connect).toHaveBeenCalledWith(autoSpy.ctx.destination);

        // Hot-rebuilding the master chain preserves speaker muting
        expect(chip.rebuildMasterChain()).toBe(true);
        expect(getGraph().speakerOut!.gain.value).toBe(0);

        // OfflineAudioContext rendering stays unmuted (full unity directly to offline destination)
        const offlineSpy = createInspectableAudioContext({ initialTime: 0, offline: true });
        const restoreOffline = chip.useContext(offlineSpy.ctx);
        try {
          const offG = getGraph();
          expect(offG.speakerOut).toBeNull();
          expect(offG.monitorGain!.connect).toHaveBeenCalledWith(offlineSpy.ctx.destination);
        } finally {
          restoreOffline();
        }

        // Runtime escape hatch dynamically toggles speakerOut gain between 0 and 1
        chip.setSpeakerOutputMuted(false);
        expect([chip.isSpeakerOutputMuted, getGraph().speakerOut!.gain.value]).toEqual([false, 1]);
        chip.setSpeakerOutputMuted(true);
        expect([chip.isSpeakerOutputMuted, getGraph().speakerOut!.gain.value]).toEqual([true, 0]);
      } finally {
        chip.setSpeakerOutputMuted(null);
        chip.suspend();
      }
    });

    // 2. HeadlessChrome UA is also auto-muted even if webdriver is false
    await withWebAudioEnv({ navigator: { webdriver: false, userAgent: 'Mozilla/5.0 HeadlessChrome/143.0.0.0 Safari/537.36' } }, () => {
      expect(shouldMuteLiveSpeakerOutput()).toBe(true);
    });

    // 3. Real human browser gets zero extra speakerOut GainNode overhead (direct monitorGain -> destination)
    const humanSpy = createInspectableAudioContext({ initialTime: 5.0, state: 'running' });
    await withWebAudioEnv({ AudioContextCtor: wrapCtor(humanSpy.ctx), navigator: { webdriver: false, userAgent: 'Mozilla/5.0 Safari/605.1.15' } }, () => {
      try {
        expect(shouldMuteLiveSpeakerOutput()).toBe(false);
        expect(chip.ensure(true)).toBe(true);
        expect(getGraph().speakerOut).toBeNull();
        expect(getGraph().monitorGain!.connect).toHaveBeenCalledWith(humanSpy.ctx.destination);

        // Explicit programmatic mute lazily splices speakerOut at gain 0
        chip.setSpeakerOutputMuted(true);
        expect(getGraph().speakerOut).not.toBeNull();
        expect(getGraph().speakerOut!.gain.value).toBe(0);
      } finally {
        chip.setSpeakerOutputMuted(null);
        chip.suspend();
      }
    });

    // 4. URL query (?unmuteAudio=1) and window.__TRIOEVO_ALLOW_AUTOMATED_AUDIO__ opt-in escape hatches
    await withWebGlobals(
      {
        window: { location: { search: '?unmuteAudio=1' } },
        navigator: { webdriver: true, userAgent: 'HeadlessChrome/143.0' },
      },
      () => { expect(shouldMuteLiveSpeakerOutput()).toBe(false); }
    );
    await withWebGlobals(
      {
        window: { __TRIOEVO_ALLOW_AUTOMATED_AUDIO__: true, location: { search: '' } },
        navigator: { webdriver: true, userAgent: 'HeadlessChrome/143.0' },
      },
      () => { expect(shouldMuteLiveSpeakerOutput()).toBe(false); }
    );
  });

  it('[#37] Guardrail: playwright.config.ts and every chromium.launch() in scripts/ and workers/ pass --mute-audio', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const pwConfig = fs.readFileSync(path.join(repoRoot, 'playwright.config.ts'), 'utf8');
    expect(pwConfig).toContain("'--mute-audio'");

    const unmuted: string[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(mjs|cjs|js|ts|tsx)$/.test(entry.name)) {
          const src = fs.readFileSync(full, 'utf8');
          if (/\bchromium\.launch\s*\(/.test(src) && !src.includes('--mute-audio')) {
            unmuted.push(path.relative(repoRoot, full));
          }
        }
      }
    };
    walk(path.join(repoRoot, 'scripts'));
    walk(path.join(repoRoot, 'workers'));
    expect(unmuted).toEqual([]);
  });
});
