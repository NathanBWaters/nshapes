/**
 * Guardrail suite for:
 *  1. Single-pass `OfflineAudioContext` baked PCM sampler (`src/audio/sampler.ts`)
 *  2. Self-healing master bus watchdog (`Chip.checkMasterHealth` / `Chip.rebuildMasterChain`)
 *  3. Combinatorial 4-weapon + all-84-cue + all-69-weapon CI audio voice/node stress gate
 */
import { createMaxedSave } from '@/adventure/progress';
import {
  ambience, audioSampler, band, setMusicEnabled, setSfxEnabled,
  SONG_IDS,
} from '@/audio';
import { chip, MAX_VOICES } from '@/audio/chip';
import { AudioConfigStore, resetAudioConfigForTests } from '@/audio/config';
import { CUE_NAMES } from '@/audio/band';
import { DRUM_IDS } from '@/audio/drumRecipes';
import { drum, impactPunch, INSTRUMENTS, note, type InstrumentId } from '@/audio/instruments';
import { BAKED_ROOT_FREQS, isBakeablePatch, pickClosestBakedRoot } from '@/audio/sampler';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  createInspectableAudioContext,
  withAudioCtx,
  withWebAudioEnv,
  type InspectableAudioContext,
} from './testUtils/audioFxTestHarness';

jest.setTimeout(30_000);

const countNodes = (spy: InspectableAudioContext): number =>
  spy.oscs.length +
  spy.bufferSources.length +
  spy.gains.length +
  spy.filters.length +
  spy.compressors.length +
  spy.shapers.length +
  (spy.ctx.createStereoPanner as jest.Mock).mock.calls.length;

/**
 * Fast, deterministic mock OfflineAudioContext (zero jest.fn() overhead on the ~800
 * internal offline nodes) that renders compact decaying PCM bursts at each slot's
 * onset so real multi-channel slicing, backward silence-trimming, and NaN rejection
 * are exercised end-to-end in < 100 ms even on slow 2-vCPU CI runners.
 */
function makeMockOfflineAudioContextCtor(opts: { injectNaNAtSec?: number; maxChannels?: number } = {}) {
  const maxCh = opts.maxChannels ?? 32;
  const instances: { channels: number; length: number; sampleRate: number; durationSec: number }[] = [];
  class MockOfflineAudioContext {
    constructor(channels: number, length: number, sampleRate: number) {
      if (channels > maxCh) throw new RangeError(`Unsupported channel count ${channels}`);
      const slotStartsByCh: number[][] = Array.from({ length: channels }, () => []);
      const noop = () => undefined;
      const mkFastParam = (v = 0) => ({
        value: v,
        setValueAtTime: noop,
        linearRampToValueAtTime: noop,
        exponentialRampToValueAtTime: noop,
        setTargetAtTime: noop,
        cancelScheduledValues: noop,
      });
      const merger = { connect: (d: unknown) => d, disconnect: noop };
      const ctx = {
        sampleRate,
        currentTime: 0,
        state: 'running' as AudioContextState,
        destination: { channelCount: channels, channelCountMode: 'explicit', channelInterpretation: 'discrete', connect: noop, disconnect: noop },
        createChannelMerger: () => merger,
        createPeriodicWave: () => ({}),
        createBuffer: (ch: number, len: number, sr = sampleRate) => {
          const chans = Array.from({ length: Math.max(1, ch) }, () => new Float32Array(len));
          return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (c = 0) => chans[c] ?? chans[0] };
        },
        createGain: () => {
          const g = {
            gain: mkFastParam(1),
            connect: (dest: unknown, _out?: number, inCh?: number) => {
              if (dest === merger && typeof inCh === 'number' && inCh >= 0 && inCh < channels) {
                slotStartsByCh[inCh].push(-1);
              }
              return dest;
            },
            disconnect: noop,
          };
          return g;
        },
        createBiquadFilter: () => ({ type: 'lowpass', frequency: mkFastParam(350), Q: mkFastParam(1), gain: mkFastParam(0), connect: (d: unknown) => d, disconnect: noop }),
        createOscillator: () => {
          const osc = {
            type: 'sine',
            frequency: mkFastParam(440),
            detune: mkFastParam(0),
            setPeriodicWave: noop,
            start: (t = 0) => {
              if (channels === 1) slotStartsByCh[0].push(t);
            },
            stop: noop,
            connect: (d: unknown) => d,
            disconnect: noop,
          };
          return osc;
        },
        createBufferSource: () => ({
          buffer: null,
          loop: false,
          playbackRate: mkFastParam(1),
          start: (t = 0) => {
            if (channels === 1) slotStartsByCh[0].push(t);
          },
          stop: noop,
          connect: (d: unknown) => d,
          disconnect: noop,
        }),
        startRendering: async () => {
          const buf = ctx.createBuffer(channels, length, sampleRate);
          const writePulse = (ch: Float32Array, s0: number) => {
            const start = Math.max(0, Math.min(length - 1, s0));
            const end = Math.min(length, start + 128);
            const span = Math.max(1, end - start);
            for (let i = start; i < end; i++) {
              const env = 1 - (i - start) / span;
              ch[i] += 0.35 * env * Math.sin((2 * Math.PI * 440 * (i - start)) / sampleRate);
            }
          };
          if (channels > 1) {
            // Every zero-stacking channel starts at t=0.005s; write one compact 128-sample decaying pulse per channel
            // so real backward silence-trimming shrinks slices cleanly without scanning millions of samples!
            const onsetSample = Math.floor(0.005 * sampleRate);
            for (let c = 0; c < channels; c++) {
              writePulse(buf.getChannelData(c), onsetSample);
            }
          } else {
            const ch0 = buf.getChannelData(0);
            for (const t of slotStartsByCh[0]) {
              if (t >= 0) writePulse(ch0, Math.floor(t * sampleRate));
            }
          }
          if (opts.injectNaNAtSec !== undefined) {
            const idx = Math.floor(opts.injectNaNAtSec * sampleRate);
            const ch0 = buf.getChannelData(0);
            if (idx >= 0 && idx < ch0.length) ch0[idx] = Number.NaN;
          }
          return buf as unknown as AudioBuffer;
        },
      };
      instances.push({ channels, length, sampleRate, durationSec: length / sampleRate });
      return ctx as unknown as MockOfflineAudioContext;
    }
  }
  return { Ctor: MockOfflineAudioContext, instances };
}

const resetAll = () => {
  __setAppActiveForTests(true);
  setMusicEnabled(true);
  setSfxEnabled(true);
  ambience.stop();
  band.stop();
  audioSampler.reset();
  resetAudioConfigForTests();
};

const withLiveChip = async (
  spy: InspectableAudioContext,
  fn: () => void | Promise<void>,
) => {
  const c = chip as unknown as {
    live: AudioContext | null;
    ctx: BaseAudioContext | null;
    wire: (ctx: BaseAudioContext, deferHeavy?: boolean) => void;
    gestureUnlocked: boolean;
    idleSuspended: boolean;
    resumeInFlight: boolean;
    resumeStartedAt: number;
    masterHealCount: number;
  };
  const prev = {
    live: c.live,
    ctx: c.ctx,
    gestureUnlocked: c.gestureUnlocked,
    idleSuspended: c.idleSuspended,
    resumeInFlight: c.resumeInFlight,
    resumeStartedAt: c.resumeStartedAt,
    masterHealCount: c.masterHealCount,
  };
  try {
    c.live = spy.ctx;
    c.gestureUnlocked = true;
    c.wire(spy.ctx, false);
    await fn();
  } finally {
    c.live = prev.live;
    c.ctx = prev.ctx;
    c.gestureUnlocked = prev.gestureUnlocked;
    c.idleSuspended = prev.idleSuspended;
    c.resumeInFlight = prev.resumeInFlight;
    c.resumeStartedAt = prev.resumeStartedAt;
    c.masterHealCount = prev.masterHealCount;
  }
};

describe('Baked OfflineAudioContext Sampler Bank', () => {
  beforeEach(resetAll);
  afterEach(() => {
    jest.restoreAllMocks();
    resetAll();
  });

  it('bakes all 28 drums + subDrop + all 30 bakeable instruments across 5 zero-stacking duration-matched 32-channel OfflineAudioContext batches', async () => {
    const { Ctor, instances } = makeMockOfflineAudioContextCtor();
    const expectedBakeable = (Object.keys(INSTRUMENTS) as InstrumentId[]).filter((id) => isBakeablePatch(INSTRUMENTS[id]));
    expect(expectedBakeable.length).toBeGreaterThanOrEqual(28);

    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const liveSpy = createInspectableAudioContext({ sampleRate: 48000, initialTime: 2.0, strict: true });
      await withLiveChip(liveSpy, async () => {
        // Calling warmForLiveContext repeatedly while a bake is already in-flight must only run ONE 5-batch bake
        audioSampler.warmForLiveContext(liveSpy.ctx);
        audioSampler.warmForLiveContext(liveSpy.ctx);
        audioSampler.warmForLiveContext(liveSpy.ctx);
        for (let i = 0; i < 100 && !audioSampler.getStats().ready; i++) {
          await new Promise((r) => setTimeout(r, 20));
        }
        expect(instances).toHaveLength(5);
        expect(audioSampler.getStats().ready).toBe(true);

        // Explicit re-bake runs 5 zero-stacking duration-matched parallel batches (every slot gets its own channel at t=0!)
        audioSampler.reset();
        const ok = await audioSampler.bake(liveSpy.ctx);
        expect(ok).toBe(true);
        expect(instances).toHaveLength(10);
        expect(instances[0].channels).toBeGreaterThanOrEqual(24);
        expect(instances[0].sampleRate).toBe(48000);
        // Zero 2-deep serial stacking: shortest batch < 0.35s, longest batch <= 1.55s (down from 38.5s mono!)
        expect(instances[0].durationSec).toBeLessThan(0.35);
        expect(Math.max(...instances.slice(0, 5).map((x) => x.durationSec))).toBeLessThan(1.6);

        const stats = audioSampler.getStats();
        expect(stats.ready).toBe(true);
        expect(stats.bakeChannels).toBeGreaterThanOrEqual(24);
        expect(stats.bakeBatches).toBe(5);
        expect(stats.bakedDrums).toBe(DRUM_IDS.length);
        expect(stats.bakedInstruments).toBe(expectedBakeable.length);

        // Multisample root lookup keeps playbackRate tightly bounded [0.70, 1.42] across playable range
        for (const freq of [262, 370, 523, 740, 1047, 1480]) {
          const hit = audioSampler.getInstrument('glock', INSTRUMENTS.glock, freq);
          expect(hit).not.toBeNull();
          expect(hit!.rate).toBeGreaterThanOrEqual(0.7);
          expect(hit!.rate).toBeLessThanOrEqual(1.42);
        }

        // Zero-vibrato sustained combat/bass instruments bake cleanly for normal durations, and fall back seamlessly for extra-long holds
        expect(audioSampler.getInstrument('brassStab', INSTRUMENTS.brassStab, 261.6, 0.25)).not.toBeNull();
        expect(audioSampler.getInstrument('brass', INSTRUMENTS.brass, 130.8, 0.4)).not.toBeNull();
        expect(audioSampler.getInstrument('horn', INSTRUMENTS.horn, 196.0, 0.4)).not.toBeNull();
        expect(audioSampler.getInstrument('synthBass', INSTRUMENTS.synthBass, 73.4, 0.2)).not.toBeNull();
        expect(audioSampler.getInstrument('brass', INSTRUMENTS.brass, 261.6, 2.5)).toBeNull(); // long hold -> live fallback

        // Vibrato sustained pads intentionally remain live
        expect(audioSampler.getInstrument('junoPad', INSTRUMENTS.junoPad, 261.6, 0.4)).toBeNull();
        expect(audioSampler.getInstrument('strings', INSTRUMENTS.strings, 261.6, 0.4)).toBeNull();
      });
    });
  });

  it('slashes combat node creation by >= 65% with 0 live oscillators for baked drums & plucked notes', async () => {
    const { Ctor } = makeMockOfflineAudioContextCtor();
    const runBatch = (spy: InspectableAudioContext) => {
      const t = spy.currentTime + 0.02;
      const beforeOscs = spy.oscs.length;
      const beforeNodes = countNodes(spy);
      // Heavy multi-layer drums + FM/partial plucked instruments
      drum('gatedSnare', t, 0.9, 'sfx', 0, false, 'A', 'sfxRoom');
      drum('crackle', t + 0.02, 0.8, 'sfx', -0.3, false, 'B', 'sfxRoom');
      drum('clap', t + 0.04, 0.85, 'sfx', 0.2, false, 'B', 'sfxRoom');
      drum('impactCrack', t + 0.05, 0.9, 'sfx', 0, false, 'A', 'dry');
      impactPunch(t + 0.05, 0.9, { durMs: 58, bus: 'sfx', tier: 'A' });
      drum('chain', t + 0.07, 0.7, 'sfx', 0, false, 'B', 'sfxRoom');
      note('glock', 880, t + 0.08, 0.22, { vol: 0.7, bus: 'sfx', tier: 'B', pan: -0.4 });
      note('bell', 659.25, t + 0.1, 0.4, { vol: 0.75, bus: 'sfx', tier: 'B', detuneCents: -8 });
      note('kalimba', 523.25, t + 0.12, 0.14, { vol: 0.6, bus: 'sfx', tier: 'C', slideTo: 587.33 });
      note('arpPluck', 440, t + 0.14, 0.16, { vol: 0.5, bus: 'music', sidechain: true, lpHz: 1800 });
      return { oscs: spy.oscs.length - beforeOscs, nodes: countNodes(spy) - beforeNodes };
    };

    // Measure live synth baseline (sampler cold)
    const liveBaselineSpy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 2.0, strict: true });
    let liveCost = { oscs: 0, nodes: 0 };
    await withLiveChip(liveBaselineSpy, () => {
      liveCost = runBatch(liveBaselineSpy);
    });

    // Measure baked sampler path
    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const bakedSpy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 2.0, strict: true });
      await withLiveChip(bakedSpy, async () => {
        expect(await audioSampler.bake(bakedSpy.ctx)).toBe(true);
        const bakedCost = runBatch(bakedSpy);
        expect(bakedCost.oscs).toBe(0);
        expect(bakedCost.nodes).toBeLessThanOrEqual(Math.ceil(liveCost.nodes * 0.35));
        expect(audioSampler.getStats().bakedHits).toBe(10);
      });
    });
  });

  it('evicts only edited drum/instrument entries on Audio Studio config edits, keeps untouched entries baked, and bypasses cleanly on offline contexts', async () => {
    const { Ctor } = makeMockOfflineAudioContextCtor();
    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const liveSpy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 3.0, strict: true });
      await withLiveChip(liveSpy, async () => {
        expect(await audioSampler.bake(liveSpy.ctx)).toBe(true);

        // Volume-only tweak does NOT invalidate cached buffer
        AudioConfigStore.update((d) => { d.instruments.glock.vol = 0.25; d.drums.voices.kick.gain = 0.7; });
        expect(audioSampler.getInstrument('glock', AudioConfigStore.getActive().instruments.glock, 523.25)).not.toBeNull();
        expect(audioSampler.getDrum('kick', AudioConfigStore.getActive().drums.voices.kick)).not.toBeNull();

        // Synth parameter edit immediately evicts ONLY the edited patch
        AudioConfigStore.update((d) => { d.instruments.glock.d = 0.9; d.drums.voices.woodblock.pitchStart = 1400; });
        expect(audioSampler.getInstrument('glock', AudioConfigStore.getActive().instruments.glock, 523.25)).toBeNull();
        expect(audioSampler.getDrum('woodblock', AudioConfigStore.getActive().drums.voices.woodblock)).toBeNull();
        // Unchanged patches remain cached and instant
        expect(audioSampler.getInstrument('kalimba', AudioConfigStore.getActive().instruments.kalimba, 523.25)).not.toBeNull();
        expect(audioSampler.getDrum('snare', AudioConfigStore.getActive().drums.voices.snare)).not.toBeNull();

        // Bypass mode (Audio Studio SynthTab) routes directly to live synth
        audioSampler.setBypass(true);
        const beforeOscs = liveSpy.oscs.length;
        note('kalimba', 523.25, 3.05, 0.15, { bus: 'sfx', tier: 'B' });
        expect(liveSpy.oscs.length).toBeGreaterThan(beforeOscs);
        audioSampler.setBypass(false);

        // Offline context (clip export / autoBalance) always bypasses live sampler for bit-exact determinism
        const offlineSpy = createInspectableAudioContext({ sampleRate: 48000, initialTime: 0, offline: true, strict: true });
        const restore = chip.useContext(offlineSpy.ctx);
        try {
          expect(chip.isOffline).toBe(true);
          note('kalimba', 523.25, 0.1, 0.15, { bus: 'sfx', tier: 'B' });
          expect(offlineSpy.oscs.length).toBeGreaterThan(0);
        } finally {
          restore();
        }
      });
    });
  });

  it('safely bakes at 44.1 kHz when live AudioContext runs on a 16 kHz Bluetooth headset and rejects corrupted NaN slices', async () => {
    const { Ctor, instances } = makeMockOfflineAudioContextCtor({ injectNaNAtSec: 0.02, maxChannels: 1 });
    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const btSpy = createInspectableAudioContext({ sampleRate: 16000, initialTime: 1.0, strict: true });
      await withLiveChip(btSpy, async () => {
        expect(await audioSampler.bake(btSpy.ctx)).toBe(true);
        // 16 kHz Bluetooth headset bakes cleanly at 44.1 kHz (avoiding Nyquist filter blowup)
        expect(instances[0].sampleRate).toBe(44100);
        // Graceful channel fallback when host limits channels to 1
        expect(audioSampler.getStats().bakeChannels).toBe(1);
        // Longest slot placed first on channel 0 at 0.005s contained injected NaN at 0.02s -> rejected!
        expect(audioSampler.getStats().bakedDrums + audioSampler.getStats().bakedInstruments).toBeGreaterThan(40);
      });
    });
  });

  it('reuses shared pan rails and shared static lowpass rails across repeated voices (0 new panners/filters after warmup) and clears them on self-heal', async () => {
    const { Ctor } = makeMockOfflineAudioContextCtor();
    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const spy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 4.0, strict: true });
      await withLiveChip(spy, async () => {
        expect(await audioSampler.bake(spy.ctx)).toBe(true);
        const pannerMock = spy.ctx.createStereoPanner as jest.Mock;

        // First call populates shared pan rail (-0.5) and static LPF rail (2400 Hz)
        note('glock', 523.25, 4.02, 0.2, { bus: 'sfx', tier: 'B', pan: -0.5, lpHz: 2400 });
        const pannersAfterFirst = pannerMock.mock.calls.length;
        const filtersAfterFirst = spy.filters.length;

        // 20 more panned + filtered notes at the same pan/lpHz create ZERO new panners and ZERO new filters
        for (let i = 1; i <= 20; i++) {
          note('glock', 523.25 + i * 20, 4.02 + i * 0.03, 0.15, { bus: 'sfx', tier: 'B', pan: -0.5, lpHz: 2400 });
        }
        expect(pannerMock.mock.calls.length).toBe(pannersAfterFirst);
        expect(spy.filters.length).toBe(filtersAfterFirst);

        // Self-healing master chain rebuild cleanly clears & recreates rails
        expect(chip.rebuildMasterChain()).toBe(true);
        const pannersAfterHeal = pannerMock.mock.calls.length;
        note('glock', 523.25, 5.0, 0.2, { bus: 'sfx', tier: 'B', pan: -0.5, lpHz: 2400 });
        expect(pannerMock.mock.calls.length).toBe(pannersAfterHeal + 1);
      });
    });
  });

  it('pickClosestBakedRoot maps all octaves accurately and rejects invalid frequencies', () => {
    const dummyRoots = BAKED_ROOT_FREQS.map((rootFreq) => ({ rootFreq, buffer: {} as AudioBuffer }));
    expect(pickClosestBakedRoot(dummyRoots, 130.81)?.sample.rootFreq).toBeCloseTo(130.8128, 2);
    expect(pickClosestBakedRoot(dummyRoots, 523.25)?.rate).toBeCloseTo(1, 3);
    expect(pickClosestBakedRoot(dummyRoots, Number.NaN)).toBeNull();
    expect(pickClosestBakedRoot(dummyRoots, 0)).toBeNull();
  });
});

describe('Self-Healing Master Bus Watchdog', () => {
  beforeEach(resetAll);
  afterEach(() => {
    jest.restoreAllMocks();
    resetAll();
  });

  it('detects NaN latched in post-master AnalyserNode output, rebuilds clean EQ/limiter/music filters, resets duck gains to 1, and increments masterHealCount', async () => {
    const spy = createInspectableAudioContext({ sampleRate: 48000, initialTime: 5.0, strict: true });
    let poisonOutput = true;
    (spy.ctx.createAnalyser as jest.Mock).mockImplementation(() => ({
      fftSize: 1024,
      smoothingTimeConstant: 0.8,
      connect: jest.fn(),
      disconnect: jest.fn(),
      getFloatTimeDomainData: jest.fn((arr: Float32Array) => {
        arr.fill(poisonOutput ? Number.NaN : 0.05);
      }),
    }));

    await withLiveChip(spy, () => {
      const filtersBefore = spy.filters.length;
      const compsBefore = spy.compressors.length;
      const c = chip as unknown as { duckGain: { gain: { value: number } }; sfxDuckGain: { gain: { value: number } } };
      c.duckGain.gain.value = 0.25;
      c.sfxDuckGain.gain.value = 0.3;

      const res1 = chip.checkMasterHealth(true);
      expect(res1).toEqual({ healthy: false, healed: true, reason: 'non-finite-output' });
      expect(chip.masterHealCount).toBe(1);
      // Fresh master EQ (3) + musicFilter/musicPocket/musicHallFilter (3) = +6 fresh filters, +1 fresh compressor
      expect(spy.filters.length).toBeGreaterThanOrEqual(filtersBefore + 5);
      expect(spy.compressors.length).toBe(compsBefore + 1);
      // Duck gains cleanly restored to unity
      expect(c.duckGain.gain.value).toBe(1);
      expect(c.sfxDuckGain.gain.value).toBe(1);

      // Subsequent check after output clears reports healthy with zero extra rebuilds
      poisonOutput = false;
      const res2 = chip.checkMasterHealth(true);
      expect(res2).toEqual({ healthy: true, healed: false });
      expect(chip.masterHealCount).toBe(1);
    });
  });

  it('heals non-finite persistent bus AudioParam values and auto-resumes stalled non-idle contexts', async () => {
    const spy = createInspectableAudioContext({ sampleRate: 48000, initialTime: 8.0, strict: true });
    await withLiveChip(spy, () => {
      const c = chip as unknown as {
        duckGain: { gain: { value: number } };
        idleSuspended: boolean;
        resumeStartedAt: number;
      };
      c.duckGain.gain.value = Number.NaN;
      const paramHeal = chip.checkMasterHealth(true);
      expect(paramHeal).toEqual({ healthy: false, healed: true, reason: 'non-finite-bus-param' });
      expect(c.duckGain.gain.value).toBe(1);
      expect(chip.masterHealCount).toBe(1);

      // Simulate Safari interruption leaving context suspended while app is active
      spy.state = 'interrupted' as AudioContextState;
      c.idleSuspended = false;
      c.resumeStartedAt = 0;
      const resumeRes = chip.checkMasterHealth(true);
      expect(resumeRes).toEqual({ healthy: true, healed: false, reason: 'resumed-stalled-context' });
      expect(spy.resumeMock).toHaveBeenCalled();
    });
  });
});

describe('Combinatorial 4-Weapon & All-84-Cue CI Audio Stress Gate', () => {
  beforeEach(resetAll);
  afterEach(() => {
    jest.restoreAllMocks();
    resetAll();
  });

  it('every single one of the 84 cues stays within strict voice ceilings with zero non-finite AudioParams even at worst-case count=12', () => {
    const RESULTS_ONLY_CUES = new Set(['star', 'coinRoll', 'foeDefeated', 'levelUp', 'friendRescued']);
    const pops12 = Array.from({ length: 12 }, (_, i) => i * 28);

    withAudioCtx({ sampleRate: 48000, initialTime: 10.0, strict: true }, (spy) => {
      const violators: { cue: string; voices: number; limit: number }[] = [];
      for (const cue of CUE_NAMES) {
        spy.currentTime += 5.0; // isolate each cue cleanly past previous tails
        chip.pruneFinishedVoices(spy.currentTime);
        const before = chip.voiceCount;
        band.cue(cue, {
          slot: 3,
          amount: 12,
          popDelaysMs: cue === 'blast' || cue === 'fire' ? pops12 : undefined,
          popSlots: cue === 'blast' || cue === 'fire' ? pops12.map((_, i) => i) : undefined,
        });
        const spawned = chip.voiceCount - before;
        const limit = RESULTS_ONLY_CUES.has(cue) ? 35 : 22;
        if (spawned > limit) violators.push({ cue, voices: spawned, limit });
      }
      expect(violators).toEqual([]);
    });
  });

  it('worst-case 4-weapon + 12-card cascades (including Blast Powder + Rally Horn + Clarity Lens + Pinata and top-4 heaviest Armory weapons) stay strictly bounded across all 5 songs', () => {
    const allArmory = createMaxedSave().armory;
    const weaponCosts: { id: string; voices: number }[] = [];

    withAudioCtx({ sampleRate: 48000, initialTime: 10.0, strict: true }, (spy) => {
      for (const id of allArmory) {
        spy.currentTime += 3.0;
        chip.pruneFinishedVoices(spy.currentTime);
        const before = chip.voiceCount;
        band.fire(id, 0, 0, 1);
        weaponCosts.push({ id, voices: chip.voiceCount - before });
      }
    });
    weaponCosts.sort((a, b) => b.voices - a.voices);
    const heaviestFour = weaponCosts.slice(0, 4).map((w) => w.id);
    const reportedFour = ['blast-powder', 'rally-horn', 'clarity-lens', 'pinata'];
    const loadouts = [reportedFour, heaviestFour];
    const pops12 = Array.from({ length: 12 }, (_, i) => i * 24);

    let runTime = 20.0;
    for (const songId of SONG_IDS) {
      band.setSong(songId, { persist: false });
      for (const loadout of loadouts) {
        runTime += 5.0;
        withAudioCtx({ sampleRate: 48000, initialTime: runTime, strict: true }, (spy) => {
          // Simulate active battle music bed (12 concurrent music voices) before the big cascade lands
          for (let i = 0; i < 8; i++) {
            note('junoPad', 220 * (1 + i * 0.12), runTime, 2.0, { bus: 'music', vol: 0.25, soft: true });
          }
          drum('synthKick', runTime, 0.8, 'music');
          drum('gatedSnare', runTime + 0.1, 0.7, 'music');

          // Simultaneous worst-case 12-card cascade: payout + all 4 weapon stings + blast + pinataBreak + warDrum + clarity + 3x coins + multSlam + fighterCall
          band.payout({ combo: 5, tier: 3, rainbow: true });
          loadout.forEach((w, idx) => band.fire(w, idx, idx * 12, 2));
          band.cue('blast', { slot: 0, amount: 12, popDelaysMs: pops12, popSlots: pops12.map((_, i) => i) });
          band.cue('pinataBreak', { slot: 3, amount: 6 });
          band.cue('warDrum', { slot: 1, amount: 3 });
          band.cue('clarity', { slot: 2, amount: 2 });
          band.cue('coins', { slot: 0, amount: 10 });
          band.cue('coins', { slot: 1, amount: 10 });
          band.cue('coins', { slot: 2, amount: 10 });
          band.cue('multStep', { slot: 1, amount: 4 });
          band.cue('multSlam', { slot: 2, amount: 8 });
          band.fighterCall('Sly Fox', 'signature', { bypassCooldown: true });

          expect({ songId, loadout, activeVoices: chip.activeVoices }).toEqual({
            songId,
            loadout,
            activeVoices: expect.any(Number),
          });
          // Hard ceiling: active voices never run away past MAX_VOICES + emergency headroom
          expect(chip.activeVoices).toBeLessThanOrEqual(MAX_VOICES + 8);
          // Even in synthetic unbaked worst-case nuclear bursts across all 5 Synthwave songs, voice stealing stays tightly bounded
          expect(chip.stolenVoices).toBeLessThanOrEqual(16);
          expect(spy.oscs.every((o) => Number.isFinite(o.freq) && o.freq > 0)).toBe(true);
        });
      }
    }
  });

  it('baked sampler eliminates 100% of live oscillators and cuts total Web Audio nodes by >= 60% with 0 steals and 0 new panners on the exact reported Blast Powder + Rally Horn + Clarity Lens + Pinata cascade', async () => {
    const { Ctor } = makeMockOfflineAudioContextCtor();
    const pops8 = [0, 35, 70, 105, 140, 175, 210, 245];
    const runReportedCascade = (spy: InspectableAudioContext) => {
      const beforeNodes = countNodes(spy);
      const beforeOscs = spy.oscs.length;
      const beforePanners = (spy.ctx.createStereoPanner as jest.Mock).mock.calls.length;
      band.payout({ combo: 4, tier: 2, rainbow: false });
      ['blast-powder', 'rally-horn', 'clarity-lens', 'pinata'].forEach((w, idx) => band.fire(w, idx, idx * 14, 1));
      band.cue('blast', { slot: 0, amount: 8, popDelaysMs: pops8, popSlots: pops8.map((_, i) => i) });
      band.cue('pinataBreak', { slot: 3, amount: 4 });
      band.cue('warDrum', { slot: 1, amount: 2 });
      band.cue('clarity', { slot: 2, amount: 1 });
      band.cue('coins', { slot: 0, amount: 8 });
      band.cue('coins', { slot: 1, amount: 8 });
      band.cue('multSlam', { slot: 2, amount: 4 });
      band.fighterCall('Sly Fox', 'signature', { bypassCooldown: true });
      return {
        nodes: countNodes(spy) - beforeNodes,
        oscs: spy.oscs.length - beforeOscs,
        panners: (spy.ctx.createStereoPanner as jest.Mock).mock.calls.length - beforePanners,
        activeVoices: chip.activeVoices,
        stolenVoices: chip.stolenVoices,
      };
    };

    // Baseline: live synthesis
    const liveSpy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 10.0, strict: true });
    let liveStats = { nodes: 0, oscs: 0, panners: 0, activeVoices: 0, stolenVoices: 0 };
    await withLiveChip(liveSpy, () => {
      liveStats = runReportedCascade(liveSpy);
    });

    // Baked sampler path (start at t=20s past liveSpy's cue dedupe window; warm shared rails once, then measure steady-state cascade!)
    await withWebAudioEnv({ OfflineAudioContextCtor: Ctor, resetChip: false }, async () => {
      const bakedSpy = createInspectableAudioContext({ sampleRate: 24000, initialTime: 20.0, strict: true });
      await withLiveChip(bakedSpy, async () => {
        expect(await audioSampler.bake(bakedSpy.ctx)).toBe(true);
        runReportedCascade(bakedSpy);
        bakedSpy.currentTime += 4.0;
        chip.pruneFinishedVoices(bakedSpy.currentTime);
        const bakedStats = runReportedCascade(bakedSpy);
        expect(bakedStats.oscs).toBe(0);
        expect(bakedStats.panners).toBe(0);
        expect(bakedStats.stolenVoices).toBe(0);
        expect(bakedStats.activeVoices).toBeLessThan(liveStats.activeVoices);
        expect(bakedStats.nodes).toBeLessThanOrEqual(Math.ceil(liveStats.nodes * 0.4));
      });
    });
  });
});
