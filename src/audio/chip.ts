/**
 * A tiny Game Boy–style sound chip on top of Web Audio.
 *
 *   pulse1, pulse2 — square waves with selectable duty (12.5 / 25 / 50 / 75 %)
 *   wave — 32-step, 4-bit wavetable voice (bass)
 *   noise — LFSR noise (long = hiss/snare, short = metallic hat)
 *
 * No audio files: every note and effect is synthesized live, following
 * poteto's approach. On platforms without Web Audio, everything is a no-op.
 *
 * Mastering & Routing:
 *   - 4-Tier SFX priority bus (S / A / B / C) with SFX-to-SFX ducking
 *   - Priority voice-stealing at MAX_VOICES (56) so Tier S/A cues never drop
 *   - Plucked (s === 0) envelopes honor o.dur
 *   - Dedicated 0.35 s SFX room split from a single shared 1.7 s hall convolver;
 *     zero echo delay bus on SFX
 *   - Octave pitch folding & FM Nyquist guard
 *   - Phone-speaker-safe master bus + studio monitor simulation
 */

import { Platform } from 'react-native';
import { getIsAppActive } from '@/utils/appLifecycle';
import { getActiveAudioConfig, registerAudioEngineSync, type AudioConfig } from './config';
import { FACTORY_AUDIO_CONFIG } from './defaults';
import type { Bus, Duty, MonitorMode, Patch, SfxTier, Space, Voice, VoicePriority } from './types';

export type { Bus, Duty, MonitorMode, Patch, SfxTier, Space, Voice, VoicePriority };

const MUSIC_SPACES: Space[] = ['dry', 'room', 'hall', 'echo'];
const SFX_TIERS: SfxTier[] = ['S', 'A', 'B', 'C'];
/** [reverb send, echo send] per space on the music bus */
const MUSIC_SENDS: Record<Space, [number, number]> = {
  ...FACTORY_AUDIO_CONFIG.space.musicSends,
  sfxRoom: FACTORY_AUDIO_CONFIG.space.musicSends.room,
};
/** More voices than this at once and lower-priority voices are stolen cleanly (phones) */
export const MAX_VOICES = FACTORY_AUDIO_CONFIG.buses.maxVoices;

/** 4-Tier SFX bus linear gains (ITU-R BS.1770 K-weighted balanced hierarchy: S > A > B > C). */
export const SFX_BUS_GAIN = FACTORY_AUDIO_CONFIG.buses.sfxBusGain;
export const SFX_TIER_GAINS: Record<SfxTier, number> = FACTORY_AUDIO_CONFIG.buses.sfxTierGains;
export const SFX_TIER_PRIORITY: Record<SfxTier, VoicePriority> = {
  S: 3,
  A: 2,
  B: 1,
  C: 0,
};
/** Reverb impulse lengths (s): tight 0.35 s SFX room vs single shared 1.7 s hall. */
export const REVERB_SECONDS = {
  hall: FACTORY_AUDIO_CONFIG.space.hallSeconds,
  sfxRoom: FACTORY_AUDIO_CONFIG.space.sfxRoomSeconds,
} as const;
/** Low-priority biome ambience base gain (-20 dB). */
export const AMBIENCE_BUS_GAIN = FACTORY_AUDIO_CONFIG.buses.ambienceBusGain;

/** Emergency ceiling for raw oscillator pitch (Hz) — prevents aliasing and shrieks. */
export const MAX_OSC_FREQ_HZ = FACTORY_AUDIO_CONFIG.buses.maxOscFreqHz;
/** Soft-clipper output ceiling (-0.45 dBFS ≈ 0.9495; absorbs 2x oversample ISP so true peak stays <= -0.30 dBFS). */
export const SOFT_CLIP_CEILING = Math.pow(10, -0.45 / 20);
/** Phone-speaker-safe master bus mastering parameters. */
export const MASTER_BUS = {
  ...FACTORY_AUDIO_CONFIG.master,
  softClipSamples: 4096,
} as const;

/**
 * Octave-fold frequencies above `maxHz` down into a phone-friendly register
 * while preserving exact pitch class and harmonic consonance.
 */
export const foldFreq = (freq: number, maxHz = 2600): number => {
  if (!Number.isFinite(freq) || freq <= 0 || maxHz <= 0) return freq;
  let f = freq;
  while (f > maxHz) f /= 2;
  return f;
};

/** Smooth odd-symmetric tanh soft-clipper curve capped at -0.3 dBFS. */
export const makeSoftClipCurve = (
  samples: number = MASTER_BUS.softClipSamples,
  drive: number = MASTER_BUS.softClipDrive
): Float32Array<ArrayBuffer> => {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = (Math.tanh(drive * x) / norm) * SOFT_CLIP_CEILING;
  }
  return curve;
};

let cachedSoftClipCurve: Float32Array<ArrayBuffer> | null = null;
const getDefaultSoftClipCurve = (): Float32Array<ArrayBuffer> => {
  if (!cachedSoftClipCurve) {
    cachedSoftClipCurve = makeSoftClipCurve();
  }
  return cachedSoftClipCurve;
};

type Ctx = BaseAudioContext;

interface TrackedVoice {
  at: number;
  end: number;
  priority: VoicePriority;
  bus?: Bus;
  gain: GainNode | null;
  /** Terminal AudioNode wired into a persistent bus (StereoPannerNode or GainNode) for live disconnect. */
  outNode: AudioNode | null;
  sources: AudioScheduledSourceNode[];
}

interface DyingVoice {
  disconnectAt: number;
  outNode: AudioNode | null;
}

export interface ChipDiagnostics {
  activeVoices: number;
  maxVoices: number;
  stolenVoices: number;
  voiceCount: number;
  monitorMode: MonitorMode;
  rms: number;
  peak: number;
  tiers: Record<SfxTier, { count: number; recent: boolean }>;
}

interface NativeAudioManagerLike {
  setSystemOptions?: (opts: {
    ios?: {
      category?: string;
      options?: string[];
      allowHaptics?: boolean;
      notifyOthersOnDeactivation?: boolean;
    };
  }) => void;
  setAudioSessionActivity?: (enabled: boolean) => Promise<void>;
}

interface NativeAudioModuleLike {
  AudioContext?: new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext;
  AudioManager?: NativeAudioManagerLike;
}

let nativeAudioCache: NativeAudioModuleLike | null | undefined;
let nativeSessionConfigured = false;

const loadNativeAudioModule = (): NativeAudioModuleLike | null => {
  if (Platform.OS === 'web') return null;
  if (nativeAudioCache !== undefined) return nativeAudioCache;
  try {
    nativeAudioCache = require('react-native-audio-api') as NativeAudioModuleLike;
  } catch {
    nativeAudioCache = null;
  }
  return nativeAudioCache;
};

const configureNativeSession = (active: boolean) => {
  const mgr = loadNativeAudioModule()?.AudioManager;
  if (!mgr) return;
  try {
    if (active && !nativeSessionConfigured && typeof mgr.setSystemOptions === 'function') {
      nativeSessionConfigured = true;
      mgr.setSystemOptions({
        ios: {
          // Respect iOS Silent Switch, mix gently with background music/podcasts, and keep haptics enabled
          category: 'ambient',
          options: ['mixWithOthers'],
          allowHaptics: true,
          notifyOthersOnDeactivation: true,
        },
      });
    }
    if (typeof mgr.setAudioSessionActivity === 'function') {
      void Promise.resolve(mgr.setAudioSessionActivity(active)).catch(() => undefined);
    }
  } catch {
    /* ignore audio session setup failures */
  }
};

const getAudioContextCtor = (): (new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext) | null => {
  if (Platform.OS !== 'web') {
    const NativeCtor = loadNativeAudioModule()?.AudioContext;
    if (typeof NativeCtor === 'function') return NativeCtor;
  }
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext;
    webkitAudioContext?: new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
};

export const NOTE_INDEX: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

/** "C5" → Hz (A4 = 440). Optional semitone transpose. */
export const noteToFreq = (note: string, transpose = 0): number => {
  const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(note);
  if (!m) return 0;
  const midi = (parseInt(m[2], 10) + 1) * 12 + NOTE_INDEX[m[1]] + transpose;
  return 440 * Math.pow(2, (midi - 69) / 12);
};

/** Resolve effective SFX space: clamp patch-default hall/echo to sfxRoom, keep Tier C dry, allow explicit 'hall'. */
export const resolveSpace = (bus: Bus | undefined, explicitSpace: Space | undefined, patchSpace: Space | undefined, tier?: SfxTier): Space => {
  if (bus === 'sfx') {
    if (tier === 'C') return explicitSpace === 'hall' ? 'sfxRoom' : 'dry';
    if (explicitSpace !== undefined) {
      if (explicitSpace === 'echo' || explicitSpace === 'room') return 'sfxRoom';
      return explicitSpace;
    }
    if (patchSpace === 'hall' || patchSpace === 'echo' || patchSpace === 'room' || patchSpace === 'sfxRoom') return 'sfxRoom';
    return 'dry';
  }
  const chosen = explicitSpace ?? patchSpace ?? 'dry';
  return chosen === 'sfxRoom' ? 'room' : chosen;
};

export class Chip {
  ctx: Ctx | null = null;
  private live: AudioContext | null = null;
  master: GainNode | null = null;
  musicBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  /** Low-priority biome ambience bus (-20 dB base, ducked -12 dB under Tier S/A SFX). */
  ambienceBus: GainNode | null = null;
  /** 4 priority sub-buses feeding sfxBus (S/A direct, B/C via sfxDuckGain). */
  sfxTiers: Partial<Record<SfxTier, GainNode>> = {};
  /** GainNode sitting in front of Tier B & C SFX for SFX-to-SFX ducking. */
  sfxDuckGain: GainNode | null = null;
  private ambienceDuckGain: GainNode | null = null;
  private pulseWaves = new Map<Duty, PeriodicWave>();
  private waveVoice: PeriodicWave | null = null;
  private noiseLong: AudioBuffer | null = null;
  private noiseShort: AudioBuffer | null = null;
  private musicInputs: Partial<Record<Space, GainNode>> = {};
  private musicSidechainInputs: Partial<Record<Space, GainNode>> = {};
  private sidechainBus: GainNode | null = null;
  private sidechainRevBus: GainNode | null = null;
  private sidechainEchoBus: GainNode | null = null;
  private sidechainRevSends: Partial<Record<Space, GainNode>> = {};
  private sidechainEchoSends: Partial<Record<Space, GainNode>> = {};
  private sfxInputs: Record<SfxTier, Partial<Record<Space, GainNode>>> = { S: {}, A: {}, B: {}, C: {} };
  private musicFilter: BiquadFilterNode | null = null;
  private musicPocket: BiquadFilterNode | null = null;
  private duckGain: GainNode | null = null;
  private musicHallIn: GainNode | null = null;
  private musicHallFilter: BiquadFilterNode | null = null;
  private musicHallLevel: GainNode | null = null;
  private musicHallDuck: GainNode | null = null;
  private echoes: DelayNode[] = [];
  private musicEchoIn: GainNode | null = null;
  private masterHpf: BiquadFilterNode | null = null;
  private masterPresence: BiquadFilterNode | null = null;
  private masterLpf: BiquadFilterNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterShaper: WaveShaperNode | null = null;
  private hallReverb: ConvolverNode | null = null;
  private hallOut: GainNode | null = null;
  private sfxRoomReverb: ConvolverNode | null = null;
  private sfxRoomOut: GainNode | null = null;
  private sfxRoomInBus: GainNode | null = null;
  private sfxHallInBus: GainNode | null = null;
  private musicEchoFeedback: GainNode | null = null;
  private musicEchoTone: BiquadFilterNode | null = null;
  private musicRevSends: Partial<Record<Space, GainNode>> = {};
  private musicEchoSends: Partial<Record<Space, GainNode>> = {};
  private sfxRoomSends: Partial<Record<SfxTier, GainNode>> = {};
  private sfxHallSends: Partial<Record<SfxTier, GainNode>> = {};
  private warmStage = 3; // 0=waves pending, 1=sfxRoom+echo pending, 2=hall pending, 3=warm
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private warmIdleHandle: number | null = null;
  private warmGen = 0;
  private lastEchoSeconds = 0.28;
  private currentMusicLevel = 1;
  private lastSoftClipDrive: number = MASTER_BUS.softClipDrive;
  private masterFallbackMode: 'compressor' | 'shaper' | 'plain' = 'compressor';
  private monitorHp: BiquadFilterNode | null = null;
  private monitorLp: BiquadFilterNode | null = null;
  private monitorGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> | null = null;
  private _monitorMode: MonitorMode = 'flat';
  private voices: TrackedVoice[] = [];
  private dyingVoices: DyingVoice[] = [];
  private dyingTimer: ReturnType<typeof setTimeout> | null = null;
  private gestureUnlocked = false;
  private autoplayBlocked = false;
  private lastAwaitingGesture = false;
  private lastLiveState: string | null = null;
  private autoplayListeners = new Set<() => void>();
  private stateChangeWatched = new WeakSet<AudioContext>();
  private sidechainPrimed = false;
  private lastMusicDuckAt = -Infinity;
  private lastMusicDuckEnd = -Infinity;
  private lastMusicDuckDepth = 0;
  private lastSfxDuckAt = -Infinity;
  private lastSfxDuckEnd = -Infinity;
  private lastSfxDuckDepth = 0;
  private tierStats: Record<SfxTier, { count: number; lastAt: number }> = {
    S: { count: 0, lastAt: -Infinity },
    A: { count: 0, lastAt: -Infinity },
    B: { count: 0, lastAt: -Infinity },
    C: { count: 0, lastAt: -Infinity },
  };
  /** Voices started since the context was wired (for tests and the sound studio) */
  voiceCount = 0;
  /** Lower-priority voices cleanly stolen under heavy load */
  stolenVoices = 0;
  /** Convolver impulse lengths wired on the current context (for diagnostics & tests) */
  reverbConfig: { hallSeconds: number; sfxRoomSeconds: number; sfxEchoEnabled: boolean } = {
    hallSeconds: REVERB_SECONDS.hall,
    sfxRoomSeconds: REVERB_SECONDS.sfxRoom,
    sfxEchoEnabled: false,
  };

  /** The real (speaker) context, if created. */
  get liveContext(): AudioContext | null {
    return this.live;
  }

  /** True while pointed at an OfflineAudioContext for headless bounce renders. */
  get isOffline(): boolean {
    return Boolean(
      this.ctx &&
        typeof (this.ctx as { startRendering?: unknown }).startRendering === 'function'
    );
  }

  get available(): boolean {
    return getAudioContextCtor() !== null;
  }

  get monitorMode(): MonitorMode {
    return this._monitorMode;
  }

  /** Audition-only studio monitor mode ('flat' | 'phone' | 'lowVol'). */
  setMonitorMode(mode: MonitorMode): void {
    this._monitorMode = mode;
    this.applyMonitorMode();
  }

  private applyMonitorMode(): void {
    if (!this.monitorHp || !this.monitorLp || !this.monitorGain) return;
    if (this._monitorMode === 'phone') {
      this.monitorHp.type = 'highpass';
      this.monitorHp.frequency.value = 300;
      this.monitorHp.Q.value = 0.707;
      this.monitorLp.type = 'lowpass';
      this.monitorLp.frequency.value = 5000;
      this.monitorLp.Q.value = 0.707;
      this.monitorGain.gain.value = 1;
      try {
        this.monitorGain.channelCount = 1;
        this.monitorGain.channelCountMode = 'explicit';
        this.monitorGain.channelInterpretation = 'speakers';
      } catch {
        /* mock or minimal AudioNode */
      }
    } else if (this._monitorMode === 'lowVol') {
      // Zero-phase unity bypass (lowshelf @ 0 dB has H(z)=1, avoiding allpass phase-rotation overshoot post-shaper)
      this.monitorHp.type = 'lowshelf';
      if (this.monitorHp.gain) this.monitorHp.gain.value = 0;
      this.monitorLp.type = 'lowshelf';
      if (this.monitorLp.gain) this.monitorLp.gain.value = 0;
      this.monitorGain.gain.value = Math.pow(10, -12 / 20);
      try {
        this.monitorGain.channelCount = 2;
        this.monitorGain.channelCountMode = 'max';
      } catch {
        /* ignore */
      }
    } else {
      this.monitorHp.type = 'lowshelf';
      if (this.monitorHp.gain) this.monitorHp.gain.value = 0;
      this.monitorLp.type = 'lowshelf';
      if (this.monitorLp.gain) this.monitorLp.gain.value = 0;
      this.monitorGain.gain.value = 1;
      try {
        this.monitorGain.channelCount = 2;
        this.monitorGain.channelCountMode = 'max';
      } catch {
        /* ignore */
      }
    }
  }

  /** Lazily attach an AnalyserNode ONLY when Audio Studio diagnostics actively request metering. */
  private ensureAnalyser(): void {
    if (this.analyser || !this.ctx || !this.monitorGain) return;
    if (typeof this.ctx.createAnalyser !== 'function') return;
    try {
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      this.monitorGain.connect(an);
      this.analyser = an;
      this.analyserBuf = new Float32Array(an.fftSize);
    } catch {
      this.analyser = null;
      this.analyserBuf = null;
    }
  }

  /** Live studio diagnostics: polyphony, stolen voices, tier activity & real-time RMS/peak. */
  getDiagnostics(): ChipDiagnostics {
    this.ensureAnalyser();
    const now = this.now;
    let rms = 0;
    let peak = 0;
    if (this.analyser && this.analyserBuf && typeof this.analyser.getFloatTimeDomainData === 'function') {
      try {
        this.analyser.getFloatTimeDomainData(this.analyserBuf);
        let sum = 0;
        for (let i = 0; i < this.analyserBuf.length; i++) {
          const v = Math.abs(this.analyserBuf[i]);
          if (v > peak) peak = v;
          sum += v * v;
        }
        rms = Math.sqrt(sum / this.analyserBuf.length);
      } catch {
        /* ignore analyser read errors */
      }
    }
    return {
      activeVoices: this.activeVoices,
      maxVoices: getActiveAudioConfig().buses.maxVoices,
      stolenVoices: this.stolenVoices,
      voiceCount: this.voiceCount,
      monitorMode: this._monitorMode,
      rms,
      peak,
      tiers: {
        S: { count: this.tierStats.S.count, recent: now - this.tierStats.S.lastAt < 0.75 },
        A: { count: this.tierStats.A.count, recent: now - this.tierStats.A.lastAt < 0.75 },
        B: { count: this.tierStats.B.count, recent: now - this.tierStats.B.lastAt < 0.75 },
        C: { count: this.tierStats.C.count, recent: now - this.tierStats.C.lastAt < 0.75 },
      },
    };
  }

  /**
   * True on Web when playback was attempted while the browser's autoplay policy
   * held Web Audio suspended/disallowed until a user gesture.
   */
  get isAwaitingUserGesture(): boolean {
    if (Platform.OS !== 'web') return false;
    if (this.live && this.live.state === 'running') return false;
    return this.autoplayBlocked || (Boolean(this.live) && this.live?.state !== 'running' && !this.gestureUnlocked);
  }

  /** Subscribe to autoplay/running state transitions on the live AudioContext. */
  subscribeAutoplayState(listener: () => void): () => void {
    this.autoplayListeners.add(listener);
    return () => {
      this.autoplayListeners.delete(listener);
    };
  }

  private notifyAutoplayState(force = false): void {
    const awaiting = this.isAwaitingUserGesture;
    if (!force && awaiting === this.lastAwaitingGesture) return;
    this.lastAwaitingGesture = awaiting;
    this.autoplayListeners.forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore subscriber errors */
      }
    });
  }

  /** Mark the live hardware context as running (clears awaiting-gesture flag & notifies listeners). */
  markLiveRunning(ctx?: AudioContext | null, forceNotify = false): void {
    if (ctx && this.live && ctx !== this.live) return;
    const live = ctx ?? this.live;
    if (!live || live.state !== 'running') return;
    const wasRunning = this.lastLiveState === 'running';
    this.lastLiveState = 'running';
    const changed =
      forceNotify || !wasRunning || !this.gestureUnlocked || this.autoplayBlocked || this.lastAwaitingGesture;
    this.gestureUnlocked = true;
    this.autoplayBlocked = false;
    if (
      this.ctx === live &&
      this.warmStage < 3 &&
      this.warmTimer === null &&
      this.warmIdleHandle === null &&
      getIsAppActive()
    ) {
      this.scheduleWarmStep(live, this.warmGen);
    }
    this.notifyAutoplayState(changed);
  }

  private watchLiveContextState(ctx: AudioContext): void {
    if (this.stateChangeWatched.has(ctx)) return;
    this.stateChangeWatched.add(ctx);
    if (typeof ctx.addEventListener !== 'function') return;
    try {
      ctx.addEventListener('statechange', () => {
        if (this.live !== ctx) return;
        const prevState = this.lastLiveState;
        this.lastLiveState = ctx.state as string;
        if (ctx.state === 'running') {
          this.markLiveRunning(ctx, prevState !== 'running');
        } else if (ctx.state === 'suspended' || (ctx.state as string) === 'interrupted') {
          this.notifyAutoplayState(true);
        }
      });
    } catch {
      /* ignore non-standard AudioContext EventTarget */
    }
  }

  private getWebAutoplayPolicy(): 'allowed' | 'allowed-muted' | 'disallowed' | null {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return null;
    const nav = navigator as unknown as {
      getAutoplayPolicy?: (type: string) => 'allowed' | 'allowed-muted' | 'disallowed';
    };
    if (typeof nav.getAutoplayPolicy !== 'function') return null;
    try {
      return nav.getAutoplayPolicy('audiocontext');
    } catch {
      return null;
    }
  }

  /**
   * Create or check the AudioContext lazily.
   *
   * On Web before a user gesture, probes at most once (unless `navigator.getAutoplayPolicy`
   * explicitly reports disallowed) so returning players with Chrome MEI, installed PWAs, and
   * autoplay-enabled browsers get title music immediately on load, while strict autoplay
   * browsers avoid repeated `AudioContext` construction, `resume()` spam, or scheduling
   * voices onto a frozen `currentTime === 0` clock.
   */
  ensure(fromUserGesture = false, resumeIfSuspended = true): boolean {
    // Offline rendering swaps `ctx` temporarily via `useContext` — never block or resume hardware audio.
    if (this.ctx && this.ctx !== this.live) return true;
    if (!getIsAppActive()) return false;
    if (this.ctx) {
      if (this.live && this.live.state === 'closed') {
        // Recover cleanly from a closed AudioContext instead of scheduling onto a dead context forever
        this.live = null;
        this.ctx = null;
        this.lastLiveState = null;
        this.pulseWaves = new Map();
        this.waveVoice = null;
        this.noiseLong = null;
        this.noiseShort = null;
      } else {
        // iOS reports 'interrupted' after calls/app switches, not just 'suspended'
        if (this.live && this.live.state !== 'running') {
          this.lastLiveState = this.live.state as string;
          if (Platform.OS !== 'web') configureNativeSession(true);
          if (resumeIfSuspended && (fromUserGesture || Platform.OS !== 'web' || this.gestureUnlocked)) {
            const resuming = this.live;
            void Promise.resolve(resuming.resume())
              .then(() => {
                if (this.live === resuming && resuming.state === 'running') {
                  this.markLiveRunning(resuming, true);
                }
              })
              .catch(() => undefined);
          }
          // On Web, do not queue live voices onto a suspended/interrupted context (they burst simultaneously on first click)
          if (Platform.OS === 'web' && !fromUserGesture && (this.live.state as string) !== 'running') {
            if (!this.gestureUnlocked) {
              this.autoplayBlocked = true;
              this.notifyAutoplayState();
            }
            return false;
          }
        } else if (this.live && this.live.state === 'running') {
          this.markLiveRunning(this.live);
        }
        // Resume deferred reverb/wave warmup if the app returned from background before warmup completed
        if (this.live && this.ctx === this.live && this.warmStage < 3 && this.warmTimer === null && this.warmIdleHandle === null) {
          this.scheduleWarmStep(this.live, this.warmGen);
        }
        return true;
      }
    }
    if (Platform.OS === 'web' && !fromUserGesture && !this.gestureUnlocked) {
      if (this.autoplayBlocked) return false;
      const policy = this.getWebAutoplayPolicy();
      if (policy === 'disallowed' || policy === 'allowed-muted') {
        this.autoplayBlocked = true;
        this.notifyAutoplayState();
        return false;
      }
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    try {
      if (Platform.OS !== 'web') configureNativeSession(true);
      // Prefer 'balanced' latencyHint (~21 ms iOS 1024-frame I/O / Android Oboe PerformanceMode::None)
      // instead of 'interactive' (2.67 ms deadline) to eliminate real-time audio-thread XRuns during combat cascades.
      let ctx: AudioContext;
      try {
        ctx = new Ctor({ latencyHint: 'balanced' });
      } catch {
        ctx = new Ctor();
      }
      this.live = ctx;
      this.lastLiveState = ctx.state as string;
      // Fast <2 ms first-tap setup: wire dry master/music/SFX chain synchronously,
      // and defer heavy ConvolverNode impulse synthesis (196,800 samples) + wave tables to idle chunks!
      this.wire(ctx, true);
      this.watchLiveContextState(ctx);
      if (ctx.state === 'running') {
        this.markLiveRunning(ctx);
        return true;
      }
      if (Platform.OS === 'web' && !fromUserGesture && (ctx.state as string) !== 'running') {
        this.autoplayBlocked = true;
        this.notifyAutoplayState();
        return false;
      }
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  /** Cancel any queued deferred DSP warmup timers cleanly (on suspend, close, or offline swap). */
  private cancelWarmup(): void {
    if (this.warmTimer !== null) {
      clearTimeout(this.warmTimer);
      this.warmTimer = null;
    }
    if (this.warmIdleHandle !== null) {
      if (typeof window !== 'undefined') {
        const cancelIdle = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        if (typeof cancelIdle === 'function') cancelIdle(this.warmIdleHandle);
      }
      this.warmIdleHandle = null;
    }
  }

  /** Suspend the hardware AudioContext so DSP nodes (convolvers/delays) consume zero CPU when idle or backgrounded. */
  suspend(): void {
    this.cancelWarmup();
    if (this.dyingTimer) {
      clearTimeout(this.dyingTimer);
      this.dyingTimer = null;
    }
    this.flushDyingVoices(Infinity);
    const state = this.live?.state as string | undefined;
    if (this.live && state !== 'suspended' && state !== 'closed' && typeof this.live.suspend === 'function') {
      this.lastLiveState = 'suspended';
      void Promise.resolve(this.live.suspend()).catch(() => undefined);
    }
    if (Platform.OS !== 'web' && this.live) {
      configureNativeSession(false);
    }
  }

  /**
   * Point the chip at another context (e.g. an OfflineAudioContext to render
   * a preview to a buffer). Returns a function that restores the live one.
   */
  useContext(ctx: Ctx): () => void {
    this.cancelWarmup();
    const prev = {
      ctx: this.ctx,
      master: this.master,
      musicBus: this.musicBus,
      sfxBus: this.sfxBus,
      ambienceBus: this.ambienceBus,
      ambienceDuckGain: this.ambienceDuckGain,
      sfxTiers: this.sfxTiers,
      sfxDuckGain: this.sfxDuckGain,
      pulse: new Map(this.pulseWaves),
      wave: this.waveVoice,
      nl: this.noiseLong,
      ns: this.noiseShort,
      musicInputs: this.musicInputs,
      musicSidechainInputs: this.musicSidechainInputs,
      sidechainBus: this.sidechainBus,
      sidechainRevBus: this.sidechainRevBus,
      sidechainEchoBus: this.sidechainEchoBus,
      sidechainRevSends: this.sidechainRevSends,
      sidechainEchoSends: this.sidechainEchoSends,
      sfxInputs: this.sfxInputs,
      filter: this.musicFilter,
      musicPocket: this.musicPocket,
      duck: this.duckGain,
      musicHallIn: this.musicHallIn,
      musicHallFilter: this.musicHallFilter,
      musicHallLevel: this.musicHallLevel,
      musicHallDuck: this.musicHallDuck,
      echoes: this.echoes,
      musicEchoIn: this.musicEchoIn,
      masterHpf: this.masterHpf,
      masterPresence: this.masterPresence,
      masterLpf: this.masterLpf,
      masterLimiter: this.masterLimiter,
      masterShaper: this.masterShaper,
      hallReverb: this.hallReverb,
      hallOut: this.hallOut,
      sfxRoomReverb: this.sfxRoomReverb,
      sfxRoomOut: this.sfxRoomOut,
      sfxRoomInBus: this.sfxRoomInBus,
      sfxHallInBus: this.sfxHallInBus,
      musicEchoFeedback: this.musicEchoFeedback,
      musicEchoTone: this.musicEchoTone,
      musicRevSends: this.musicRevSends,
      musicEchoSends: this.musicEchoSends,
      sfxRoomSends: this.sfxRoomSends,
      sfxHallSends: this.sfxHallSends,
      warmStage: this.warmStage,
      warmGen: this.warmGen,
      currentMusicLevel: this.currentMusicLevel,
      lastSoftClipDrive: this.lastSoftClipDrive,
      masterFallbackMode: this.masterFallbackMode,
      reverbConfig: { ...this.reverbConfig },
      monitorHp: this.monitorHp,
      monitorLp: this.monitorLp,
      monitorGain: this.monitorGain,
      analyser: this.analyser,
      analyserBuf: this.analyserBuf,
      voices: this.voices,
      dyingVoices: this.dyingVoices,
      sidechainPrimed: this.sidechainPrimed,
      lastMusicDuckAt: this.lastMusicDuckAt,
      lastMusicDuckEnd: this.lastMusicDuckEnd,
      lastMusicDuckDepth: this.lastMusicDuckDepth,
      lastSfxDuckAt: this.lastSfxDuckAt,
      lastSfxDuckEnd: this.lastSfxDuckEnd,
      lastSfxDuckDepth: this.lastSfxDuckDepth,
      voiceCount: this.voiceCount,
      stolenVoices: this.stolenVoices,
      tierStats: this.tierStats,
    };
    this.pulseWaves = new Map();
    this.waveVoice = null;
    this.noiseLong = null;
    this.noiseShort = null;
    this.wire(ctx, false);
    return () => {
      this.cancelWarmup();
      if (this.dyingTimer) {
        clearTimeout(this.dyingTimer);
        this.dyingTimer = null;
      }
      this.ctx = prev.ctx;
      this.master = prev.master;
      this.musicBus = prev.musicBus;
      this.sfxBus = prev.sfxBus;
      this.ambienceBus = prev.ambienceBus;
      this.ambienceDuckGain = prev.ambienceDuckGain;
      this.sfxTiers = prev.sfxTiers;
      this.sfxDuckGain = prev.sfxDuckGain;
      this.pulseWaves = prev.pulse;
      this.waveVoice = prev.wave;
      this.noiseLong = prev.nl;
      this.noiseShort = prev.ns;
      this.musicInputs = prev.musicInputs;
      this.musicSidechainInputs = prev.musicSidechainInputs;
      this.sidechainBus = prev.sidechainBus;
      this.sidechainRevBus = prev.sidechainRevBus;
      this.sidechainEchoBus = prev.sidechainEchoBus;
      this.sidechainRevSends = prev.sidechainRevSends;
      this.sidechainEchoSends = prev.sidechainEchoSends;
      this.sfxInputs = prev.sfxInputs;
      this.musicFilter = prev.filter;
      this.musicPocket = prev.musicPocket;
      this.duckGain = prev.duck;
      this.musicHallIn = prev.musicHallIn;
      this.musicHallFilter = prev.musicHallFilter;
      this.musicHallLevel = prev.musicHallLevel;
      this.musicHallDuck = prev.musicHallDuck;
      this.echoes = prev.echoes;
      this.musicEchoIn = prev.musicEchoIn;
      this.masterHpf = prev.masterHpf;
      this.masterPresence = prev.masterPresence;
      this.masterLpf = prev.masterLpf;
      this.masterLimiter = prev.masterLimiter;
      this.masterShaper = prev.masterShaper;
      this.hallReverb = prev.hallReverb;
      this.hallOut = prev.hallOut;
      this.sfxRoomReverb = prev.sfxRoomReverb;
      this.sfxRoomOut = prev.sfxRoomOut;
      this.sfxRoomInBus = prev.sfxRoomInBus;
      this.sfxHallInBus = prev.sfxHallInBus;
      this.musicEchoFeedback = prev.musicEchoFeedback;
      this.musicEchoTone = prev.musicEchoTone;
      this.musicRevSends = prev.musicRevSends;
      this.musicEchoSends = prev.musicEchoSends;
      this.sfxRoomSends = prev.sfxRoomSends;
      this.sfxHallSends = prev.sfxHallSends;
      this.warmStage = prev.warmStage;
      this.warmGen = prev.warmGen;
      this.currentMusicLevel = prev.currentMusicLevel;
      this.lastSoftClipDrive = prev.lastSoftClipDrive;
      this.masterFallbackMode = prev.masterFallbackMode;
      this.reverbConfig = prev.reverbConfig;
      this.monitorHp = prev.monitorHp;
      this.monitorLp = prev.monitorLp;
      this.monitorGain = prev.monitorGain;
      this.analyser = prev.analyser;
      this.analyserBuf = prev.analyserBuf;
      this.voices = prev.voices;
      this.dyingVoices = prev.dyingVoices;
      this.sidechainPrimed = prev.sidechainPrimed;
      this.lastMusicDuckAt = prev.lastMusicDuckAt;
      this.lastMusicDuckEnd = prev.lastMusicDuckEnd;
      this.lastMusicDuckDepth = prev.lastMusicDuckDepth;
      this.lastSfxDuckAt = prev.lastSfxDuckAt;
      this.lastSfxDuckEnd = prev.lastSfxDuckEnd;
      this.lastSfxDuckDepth = prev.lastSfxDuckDepth;
      this.voiceCount = prev.voiceCount;
      this.stolenVoices = prev.stolenVoices;
      this.tierStats = prev.tierStats;
      if (this.ctx === this.live && this.dyingVoices.length > 0) {
        this.armDyingFlush(this.nextDyingFlushDelayMs(this.now));
      }
      if (this.ctx && this.ctx === this.live && this.warmStage < 3 && getIsAppActive()) {
        this.scheduleWarmStep(this.ctx, this.warmGen);
      }
    };
  }

  private wire(ctx: Ctx, deferHeavy = false) {
    const cfg = getActiveAudioConfig();
    this.cancelWarmup();
    this.warmGen += 1;
    if (ctx === this.live && this.dyingTimer) {
      clearTimeout(this.dyingTimer);
      this.dyingTimer = null;
    }
    this.ctx = ctx;
    this.voices = [];
    this.dyingVoices = [];
    this.sidechainPrimed = false;
    this.lastMusicDuckAt = -Infinity;
    this.lastMusicDuckEnd = -Infinity;
    this.lastMusicDuckDepth = 0;
    this.lastSfxDuckAt = -Infinity;
    this.lastSfxDuckEnd = -Infinity;
    this.lastSfxDuckDepth = 0;
    this.voiceCount = 0;
    this.stolenVoices = 0;
    this.currentMusicLevel = 1;
    this.tierStats = {
      S: { count: 0, lastAt: -Infinity },
      A: { count: 0, lastAt: -Infinity },
      B: { count: 0, lastAt: -Infinity },
      C: { count: 0, lastAt: -Infinity },
    };
    this.master = ctx.createGain();
    this.master.gain.value = cfg.master.gain * cfg.volumes.master;
    // Phone-speaker-safe master bus:
    // 70 Hz HPF → 4 kHz -3 dB presence shelf → 10.5 kHz LPF → 20:1 / 1 ms limiter → tanh -0.3 dBFS soft-clipper
    const hpf = ctx.createBiquadFilter();
    hpf.type = 'highpass';
    hpf.frequency.value = cfg.master.hpfHz;
    hpf.Q.value = cfg.master.hpfQ;
    this.masterHpf = hpf;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = cfg.master.presenceHz;
    presence.Q.value = cfg.master.presenceQ;
    if (presence.gain) presence.gain.value = cfg.master.presenceGainDb;
    this.masterPresence = presence;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cfg.master.lpfHz;
    this.masterLpf = lp;
    const postEq = this.master.connect(hpf).connect(presence).connect(lp);

    let postMaster: AudioNode = postEq;
    this.masterLimiter = null;
    this.masterShaper = null;
    // Browser Web Audio provides DynamicsCompressorNode; native react-native-audio-api
    // uses a soft-clipping WaveShaperNode fallback when createDynamicsCompressor is absent.
    if (typeof ctx.createDynamicsCompressor === 'function') {
      this.masterFallbackMode = 'compressor';
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = cfg.master.limiterThreshold;
      limiter.knee.value = cfg.master.limiterKnee;
      limiter.ratio.value = cfg.master.limiterRatio;
      limiter.attack.value = cfg.master.limiterAttack;
      limiter.release.value = cfg.master.limiterRelease;
      this.masterLimiter = limiter;
      const postLimiter = postEq.connect(limiter);
      if (typeof ctx.createWaveShaper === 'function') {
        const shaper = ctx.createWaveShaper();
        this.lastSoftClipDrive = cfg.master.softClipDrive;
        shaper.curve =
          cfg.master.softClipDrive === MASTER_BUS.softClipDrive
            ? getDefaultSoftClipCurve()
            : makeSoftClipCurve(MASTER_BUS.softClipSamples, cfg.master.softClipDrive);
        const isMobile =
          Platform.OS !== 'web' ||
          (typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent ?? ''));
        shaper.oversample = isMobile ? 'none' : '2x';
        this.masterShaper = shaper;
        postMaster = postLimiter.connect(shaper);
      } else {
        postMaster = postLimiter;
      }
    } else if (typeof ctx.createWaveShaper === 'function') {
      this.masterFallbackMode = 'shaper';
      const shaper = ctx.createWaveShaper();
      this.lastSoftClipDrive = cfg.master.softClipDrive;
      shaper.curve = makeSoftClipCurve(256, Math.max(0.2, cfg.master.softClipDrive * (1.35 / MASTER_BUS.softClipDrive)));
      shaper.oversample = 'none';
      this.masterShaper = shaper;
      this.master.gain.value = (0.82 / MASTER_BUS.gain) * cfg.master.gain * cfg.volumes.master;
      postMaster = postEq.connect(shaper);
    } else {
      this.masterFallbackMode = 'plain';
      this.master.gain.value = (0.78 / MASTER_BUS.gain) * cfg.master.gain * cfg.volumes.master;
      postMaster = postEq;
    }

    // Studio monitor simulation stage (unity/allpass bypass in 'flat' mode)
    this.monitorHp = ctx.createBiquadFilter();
    this.monitorLp = ctx.createBiquadFilter();
    this.monitorGain = ctx.createGain();
    this.applyMonitorMode();
    postMaster.connect(this.monitorHp).connect(this.monitorLp).connect(this.monitorGain).connect(ctx.destination);

    // Skip AnalyserNode at boot — created lazily on demand inside getDiagnostics() when Audio Studio opens.
    this.analyser = null;
    this.analyserBuf = null;

    // Music: bus → filter (muffles when paused or hurt) → midrange SFX pocket → duck (dips under big hits) → master
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = cfg.buses.musicBusGain * cfg.volumes.music;
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 18000;
    this.musicFilter.Q.value = 0.5;
    this.musicPocket = ctx.createBiquadFilter();
    this.musicPocket.type = 'peaking';
    this.musicPocket.frequency.value = cfg.musicBalance.pocketHz;
    this.musicPocket.Q.value = cfg.musicBalance.pocketQ;
    if (this.musicPocket.gain) this.musicPocket.gain.value = cfg.musicBalance.pocketGainDb;
    this.duckGain = ctx.createGain();
    this.musicBus.connect(this.musicFilter).connect(this.musicPocket).connect(this.duckGain).connect(this.master);

    // 4-Tier SFX priority bus: S (0 dB) & A (-1 dB) direct to sfxBus; B (-5 dB) & C (-8 dB) through sfxDuckGain
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = cfg.buses.sfxBusGain * cfg.volumes.sfx;
    this.sfxBus.connect(this.master);
    this.sfxDuckGain = ctx.createGain();
    this.sfxDuckGain.gain.value = 1;
    this.sfxDuckGain.connect(this.sfxBus);
    this.sfxTiers = {};
    for (const tier of SFX_TIERS) {
      const tg = ctx.createGain();
      tg.gain.value = cfg.buses.sfxTierGains[tier];
      tg.connect(tier === 'S' || tier === 'A' ? this.sfxBus : this.sfxDuckGain);
      this.sfxTiers[tier] = tg;
    }

    // Ambience bus (-20 dB base, ducked -12 dB under Tier S/A SFX)
    this.ambienceBus = ctx.createGain();
    this.ambienceBus.gain.value = cfg.buses.ambienceBusGain * cfg.volumes.ambience;
    this.ambienceDuckGain = ctx.createGain();
    this.ambienceDuckGain.gain.value = 1;
    this.ambienceBus.connect(this.ambienceDuckGain).connect(this.master);

    // Wet bus collectors (lightweight GainNodes) wired synchronously so voice routing never changes
    // while heavy ConvolverNode impulse synthesis (196,800 samples) & echo attach seamlessly afterwards.
    this.hallReverb = null;
    this.hallOut = null;
    this.sfxRoomReverb = null;
    this.sfxRoomOut = null;
    this.echoes = [];
    this.musicEchoFeedback = null;
    this.musicEchoTone = null;

    const musicEchoIn = ctx.createGain();
    this.musicEchoIn = musicEchoIn;

    const sfxRoomInBus = ctx.createGain();
    this.sfxRoomInBus = sfxRoomInBus;
    const sfxHallInBus = ctx.createGain();
    this.sfxHallInBus = sfxHallInBus;

    // Music-side hall send bus: muffles with musicFilter, scales with setMusicLevel,
    // and ducks under Tier S/A SFX — while keeping ceremonial SFX hall sends un-ducked
    // on the same single shared hall convolver.
    const musicHallIn = ctx.createGain();
    const musicHallFilter = ctx.createBiquadFilter();
    musicHallFilter.type = 'lowpass';
    musicHallFilter.frequency.value = 18000;
    musicHallFilter.Q.value = 0.5;
    const musicHallLevel = ctx.createGain();
    musicHallLevel.gain.value = cfg.buses.musicBusGain * cfg.volumes.music;
    const musicHallDuck = ctx.createGain();
    musicHallDuck.gain.value = 1;
    musicHallIn.connect(musicHallFilter).connect(musicHallLevel).connect(musicHallDuck);
    this.musicHallIn = musicHallIn;
    this.musicHallFilter = musicHallFilter;
    this.musicHallLevel = musicHallLevel;
    this.musicHallDuck = musicHallDuck;

    this.musicInputs = {};
    this.musicRevSends = {};
    this.musicEchoSends = {};
    for (const space of MUSIC_SPACES) {
      if (space === 'dry') {
        this.musicInputs[space] = this.musicBus;
        continue;
      }
      const g = ctx.createGain();
      g.connect(this.musicBus);
      const [rev, ech] = cfg.space.musicSends[space === 'sfxRoom' ? 'room' : space] ?? MUSIC_SENDS[space];
      const revSend = ctx.createGain();
      // musicHallLevel already applies musicBusGain * volumes.music * currentMusicLevel
      revSend.gain.value = rev;
      g.connect(revSend).connect(musicHallIn);
      this.musicRevSends[space] = revSend;

      const echSend = ctx.createGain();
      echSend.gain.value = ech;
      g.connect(echSend).connect(musicEchoIn);
      this.musicEchoSends[space] = echSend;

      this.musicInputs[space] = g;
    }
    this.musicInputs.sfxRoom = this.musicInputs.room;

    // Dedicated synthwave sidechain pump sub-buses feeding dry musicBus + wet hall/echo sends
    // so pads & rolling bass breathe cleanly across dry, hall reverb, and tempo echo alike.
    this.sidechainBus = ctx.createGain();
    this.sidechainBus.gain.value = 1;
    this.sidechainBus.connect(this.musicBus);
    this.sidechainRevBus = ctx.createGain();
    this.sidechainRevBus.gain.value = 1;
    this.sidechainRevBus.connect(musicHallIn);
    this.sidechainEchoBus = ctx.createGain();
    this.sidechainEchoBus.gain.value = 1;
    this.sidechainEchoBus.connect(musicEchoIn);
    this.musicSidechainInputs = {};
    this.sidechainRevSends = {};
    this.sidechainEchoSends = {};
    for (const space of MUSIC_SPACES) {
      if (space === 'dry') {
        this.musicSidechainInputs[space] = this.sidechainBus;
        continue;
      }
      const sg = ctx.createGain();
      sg.connect(this.sidechainBus);
      const [rev, ech] = cfg.space.musicSends[space === 'sfxRoom' ? 'room' : space] ?? MUSIC_SENDS[space];
      // Route wet sends through pumped sidechain wet buses so hall/echo breathe & duck with music
      const revSend = ctx.createGain();
      revSend.gain.value = rev;
      sg.connect(revSend).connect(this.sidechainRevBus);
      this.sidechainRevSends[space] = revSend;

      const echSend = ctx.createGain();
      echSend.gain.value = ech;
      sg.connect(echSend).connect(this.sidechainEchoBus);
      this.sidechainEchoSends[space] = echSend;

      this.musicSidechainInputs[space] = sg;
    }
    this.musicSidechainInputs.sfxRoom = this.musicSidechainInputs.room;

    this.sfxInputs = { S: {}, A: {}, B: {}, C: {} };
    this.sfxRoomSends = {};
    this.sfxHallSends = {};
    for (const tier of SFX_TIERS) {
      const tierOut = this.sfxTiers[tier]!;
      this.sfxInputs[tier].dry = tierOut;
      if (tier === 'C') {
        // Tier C UI cues stay strictly dry unless explicitly elevated
        this.sfxInputs[tier].sfxRoom = tierOut;
        this.sfxInputs[tier].room = tierOut;
        this.sfxInputs[tier].echo = tierOut;
        this.sfxInputs[tier].hall = tierOut;
        continue;
      }
      const roomIn = ctx.createGain();
      roomIn.connect(tierOut);
      const roomSend = ctx.createGain();
      roomSend.gain.value = cfg.space.sfxRoomSendScale * cfg.buses.sfxTierGains[tier];
      roomIn.connect(roomSend).connect(sfxRoomInBus);
      this.sfxRoomSends[tier] = roomSend;
      this.sfxInputs[tier].sfxRoom = roomIn;
      this.sfxInputs[tier].room = roomIn;
      this.sfxInputs[tier].echo = roomIn;

      const hallIn = ctx.createGain();
      hallIn.connect(tierOut);
      const hallSend = ctx.createGain();
      hallSend.gain.value = cfg.space.sfxHallSendScale * cfg.buses.sfxBusGain * cfg.volumes.sfx * cfg.buses.sfxTierGains[tier];
      hallIn.connect(hallSend).connect(sfxHallInBus);
      this.sfxHallSends[tier] = hallSend;
      this.sfxInputs[tier].hall = hallIn;
    }

    this.reverbConfig = {
      hallSeconds: cfg.space.hallSeconds,
      sfxRoomSeconds: cfg.space.sfxRoomSeconds,
      sfxEchoEnabled: false,
    };

    if (deferHeavy) {
      this.warmStage = 0;
      this.scheduleWarmStep(ctx, this.warmGen);
    } else {
      this.attachEcho(ctx, cfg);
      this.attachSfxRoomReverb(ctx, cfg);
      this.attachHallReverb(ctx, cfg);
      this.buildWaves(ctx);
      this.warmStage = 3;
    }
  }

  private attachEcho(ctx: Ctx, cfg: AudioConfig) {
    if (this.echoes.length > 0 || !this.musicEchoIn || !this.musicBus) return;
    const musicEcho = ctx.createDelay(1.5);
    musicEcho.delayTime.value = Math.max(0.05, Math.min(1.4, this.lastEchoSeconds));
    const feedback = ctx.createGain();
    feedback.gain.value = cfg.space.musicEchoFeedback;
    this.musicEchoFeedback = feedback;
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = 'lowpass';
    echoTone.frequency.value = cfg.space.musicEchoFilterHz;
    this.musicEchoTone = echoTone;
    this.musicEchoIn.connect(musicEcho);
    musicEcho.connect(echoTone).connect(feedback).connect(musicEcho);
    echoTone.connect(this.musicBus);
    this.echoes = [musicEcho];
  }

  private attachSfxRoomReverb(ctx: Ctx, cfg: AudioConfig) {
    if (this.sfxRoomReverb || !this.sfxRoomInBus || !this.sfxBus) return;
    const sfxRoomTail = this.impulse(ctx, cfg.space.sfxRoomSeconds, true);
    const sfxRoomReverb = ctx.createConvolver();
    sfxRoomReverb.buffer = sfxRoomTail;
    this.sfxRoomReverb = sfxRoomReverb;
    const sfxRoomOut = ctx.createGain();
    sfxRoomOut.gain.value = cfg.space.sfxRoomOutGain;
    this.sfxRoomOut = sfxRoomOut;
    this.sfxRoomInBus.connect(sfxRoomReverb);
    sfxRoomReverb.connect(sfxRoomOut).connect(this.sfxBus);
    this.reverbConfig.sfxRoomSeconds = cfg.space.sfxRoomSeconds;
  }

  private attachHallReverb(ctx: Ctx, cfg: AudioConfig) {
    if (this.hallReverb || !this.master) return;
    const hallTail = this.impulse(ctx, cfg.space.hallSeconds, false);
    const hallReverb = ctx.createConvolver();
    hallReverb.buffer = hallTail;
    this.hallReverb = hallReverb;
    const hallOut = ctx.createGain();
    hallOut.gain.value = cfg.space.hallOutGain;
    this.hallOut = hallOut;
    if (this.musicHallDuck) this.musicHallDuck.connect(hallReverb);
    if (this.sfxHallInBus) this.sfxHallInBus.connect(hallReverb);
    hallReverb.connect(hallOut).connect(this.master);
    this.reverbConfig.hallSeconds = cfg.space.hallSeconds;
  }

  /**
   * Chunked idle warmup for the live hardware AudioContext so tap #1 never stalls
   * on 196,800-sample ConvolverNode impulses or PeriodicWave/LFSR synthesis.
   */
  private scheduleWarmStep(ctx: Ctx, gen: number): void {
    if (this.warmStage >= 3) return;
    if (this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
    const runStep = () => {
      this.warmTimer = null;
      this.warmIdleHandle = null;
      if (this.warmGen !== gen || this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
      const liveState = (ctx as AudioContext).state as string | undefined;
      if (liveState === 'closed' || liveState === 'suspended') return;
      const cfg = getActiveAudioConfig();
      try {
        if (this.warmStage === 0) {
          this.buildWaves(ctx);
          this.warmStage = 1;
        } else if (this.warmStage === 1) {
          this.attachEcho(ctx, cfg);
          this.attachSfxRoomReverb(ctx, cfg);
          this.warmStage = 2;
        } else if (this.warmStage === 2) {
          this.attachHallReverb(ctx, cfg);
          this.warmStage = 3;
        }
      } catch {
        this.warmStage = 3;
        return;
      }
      if (this.warmStage < 3) {
        this.scheduleWarmStep(ctx, gen);
      }
    };

    const delayMs = this.warmStage === 0 ? 24 : 32;
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      if (this.warmGen !== gen || this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
      const reqIdle =
        typeof window !== 'undefined'
          ? (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
              .requestIdleCallback
          : undefined;
      if (typeof reqIdle === 'function') {
        this.warmIdleHandle = reqIdle(runStep, { timeout: 120 });
      } else {
        runStep();
      }
    }, delayMs);
  }

  /** Apply live AudioConfig changes immediately to every active Web Audio node without restarting playback. */
  applyAudioConfig(cfg: AudioConfig = getActiveAudioConfig()): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const masterScale =
      this.masterFallbackMode === 'shaper'
        ? 0.82 / MASTER_BUS.gain
        : this.masterFallbackMode === 'plain'
          ? 0.78 / MASTER_BUS.gain
          : 1;
    if (this.master) {
      this.master.gain.value = cfg.master.gain * cfg.volumes.master * masterScale;
    }
    if (this.masterHpf) {
      this.masterHpf.frequency.value = cfg.master.hpfHz;
      this.masterHpf.Q.value = cfg.master.hpfQ;
    }
    if (this.masterPresence) {
      this.masterPresence.frequency.value = cfg.master.presenceHz;
      this.masterPresence.Q.value = cfg.master.presenceQ;
      if (this.masterPresence.gain) this.masterPresence.gain.value = cfg.master.presenceGainDb;
    }
    if (this.masterLpf) {
      this.masterLpf.frequency.value = cfg.master.lpfHz;
    }
    if (this.masterLimiter) {
      this.masterLimiter.threshold.value = cfg.master.limiterThreshold;
      this.masterLimiter.knee.value = cfg.master.limiterKnee;
      this.masterLimiter.ratio.value = cfg.master.limiterRatio;
      this.masterLimiter.attack.value = cfg.master.limiterAttack;
      this.masterLimiter.release.value = cfg.master.limiterRelease;
    }
    if (this.masterShaper && Math.abs(this.lastSoftClipDrive - cfg.master.softClipDrive) > 0.001) {
      this.lastSoftClipDrive = cfg.master.softClipDrive;
      const samples = this.masterFallbackMode === 'shaper' ? 256 : MASTER_BUS.softClipSamples;
      const drive =
        this.masterFallbackMode === 'shaper'
          ? Math.max(0.2, cfg.master.softClipDrive * (1.35 / MASTER_BUS.softClipDrive))
          : cfg.master.softClipDrive;
      try {
        this.masterShaper.curve = makeSoftClipCurve(samples, drive);
      } catch {
        /* ignore mock AudioNode */
      }
    }
    if (this.musicBus) {
      const targetMusicGain = cfg.buses.musicBusGain * cfg.volumes.music * this.currentMusicLevel;
      try {
        this.musicBus.gain.setTargetAtTime(targetMusicGain, this.now, 0.015);
      } catch {
        this.musicBus.gain.value = targetMusicGain;
      }
    }
    if (this.musicHallLevel) {
      const targetMusicGain = cfg.buses.musicBusGain * cfg.volumes.music * this.currentMusicLevel;
      try {
        this.musicHallLevel.gain.setTargetAtTime(targetMusicGain, this.now, 0.015);
      } catch {
        this.musicHallLevel.gain.value = targetMusicGain;
      }
    }
    if (this.musicPocket) {
      this.musicPocket.frequency.value = cfg.musicBalance.pocketHz;
      this.musicPocket.Q.value = cfg.musicBalance.pocketQ;
      if (this.musicPocket.gain) this.musicPocket.gain.value = cfg.musicBalance.pocketGainDb;
    }
    if (this.sfxBus) {
      this.sfxBus.gain.value = cfg.buses.sfxBusGain * cfg.volumes.sfx;
    }
    for (const tier of SFX_TIERS) {
      const tg = this.sfxTiers[tier];
      if (tg) tg.gain.value = cfg.buses.sfxTierGains[tier];
      const rs = this.sfxRoomSends[tier];
      if (rs) rs.gain.value = cfg.space.sfxRoomSendScale * cfg.buses.sfxTierGains[tier];
      const hs = this.sfxHallSends[tier];
      if (hs) hs.gain.value = cfg.space.sfxHallSendScale * cfg.buses.sfxBusGain * cfg.volumes.sfx * cfg.buses.sfxTierGains[tier];
    }
    if (this.ambienceBus) {
      this.ambienceBus.gain.value = cfg.buses.ambienceBusGain * cfg.volumes.ambience;
    }
    if (this.hallOut) this.hallOut.gain.value = cfg.space.hallOutGain;
    if (this.sfxRoomOut) this.sfxRoomOut.gain.value = cfg.space.sfxRoomOutGain;
    if (this.musicEchoFeedback) this.musicEchoFeedback.gain.value = cfg.space.musicEchoFeedback;
    if (this.musicEchoTone) this.musicEchoTone.frequency.value = cfg.space.musicEchoFilterHz;
    for (const space of MUSIC_SPACES) {
      if (space === 'dry') continue;
      const [rev, ech] = cfg.space.musicSends[space === 'sfxRoom' ? 'room' : space] ?? MUSIC_SENDS[space];
      const rs = this.musicRevSends[space];
      if (rs) rs.gain.value = rev;
      const es = this.musicEchoSends[space];
      if (es) es.gain.value = ech;
      const srs = this.sidechainRevSends[space];
      if (srs) srs.gain.value = rev;
      const ses = this.sidechainEchoSends[space];
      if (ses) ses.gain.value = ech;
    }
    if (this.hallReverb && Math.abs(this.reverbConfig.hallSeconds - cfg.space.hallSeconds) > 0.01) {
      this.reverbConfig.hallSeconds = cfg.space.hallSeconds;
      try {
        this.hallReverb.buffer = this.impulse(ctx, cfg.space.hallSeconds, false);
      } catch {
        /* ignore mock ConvolverNode */
      }
    }
    if (this.sfxRoomReverb && Math.abs(this.reverbConfig.sfxRoomSeconds - cfg.space.sfxRoomSeconds) > 0.01) {
      this.reverbConfig.sfxRoomSeconds = cfg.space.sfxRoomSeconds;
      try {
        this.sfxRoomReverb.buffer = this.impulse(ctx, cfg.space.sfxRoomSeconds, true);
      } catch {
        /* ignore mock ConvolverNode */
      }
    }
  }

  /** A reverb tail made of decaying noise: darker as it fades, like a room. */
  private impulse(ctx: Ctx, seconds: number, fastDamp = false): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const channels = Math.min(2, ctx.destination.channelCount || 1);
    const buf = ctx.createBuffer(channels, len, ctx.sampleRate);
    let seed = fastDamp ? 0x51a7c3d : 0x2f6e2b1;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x80000000 - 1;
    };
    const fadeIn = fastDamp ? 140 : 400;
    for (let c = 0; c < channels; c++) {
      const data = buf.getChannelData(c);
      let smooth = 0;
      for (let i = 0; i < len; i++) {
        const k = i / len;
        const damp = fastDamp ? 0.45 + 0.5 * k : 0.25 + 0.7 * k; // high frequencies die first
        smooth = smooth * damp + rand() * (1 - damp);
        const u = 1 - k;
        const u2 = u * u;
        const env = fastDamp ? u2 * u * Math.sqrt(u) : u2 * Math.sqrt(u);
        data[i] = smooth * env * (i < fadeIn ? i / fadeIn : 1);
      }
    }
    return buf;
  }

  private input(bus: Bus | undefined, space: Space | undefined, tier?: SfxTier, sidechain?: boolean): GainNode | null {
    if (bus === 'sfx') {
      const t = tier ?? 'B';
      const s = space ?? 'dry';
      return this.sfxInputs[t][s] ?? this.sfxTiers[t] ?? this.sfxBus;
    }
    const s = space === 'sfxRoom' ? 'room' : space ?? 'dry';
    if (sidechain) return this.musicSidechainInputs[s] ?? this.sidechainBus ?? this.musicBus;
    return this.musicInputs[s] ?? this.musicBus;
  }

  /** Keep live hardware timestamps strictly ahead of `ctx.currentTime` while keeping offline renders bit-exact. */
  private safeAt(at: number): number {
    return this.ctx && this.ctx === this.live ? Math.max(this.now + 0.002, at) : at;
  }

  /** Smoothly cancel future automation while holding the active curve value (eliminates 1-sample gain clicks). */
  private cancelSmooth(param: AudioParam, at: number): boolean {
    const withHold = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof withHold.cancelAndHoldAtTime === 'function') {
      try {
        withHold.cancelAndHoldAtTime(at);
        return true;
      } catch {
        /* fall through to cancelScheduledValues */
      }
    }
    try {
      param.cancelScheduledValues(at);
    } catch {
      /* ignore minimal mock AudioParam */
    }
    return false;
  }

  private disconnectNode(node: AudioNode | null): void {
    if (!node || !this.ctx || this.ctx !== this.live) return;
    try {
      if (typeof node.disconnect === 'function') node.disconnect();
    } catch {
      /* already disconnected or mock node */
    }
  }

  private flushDyingVoices(now: number): void {
    if (this.dyingVoices.length === 0) return;
    let write = 0;
    for (let i = 0; i < this.dyingVoices.length; i++) {
      const entry = this.dyingVoices[i];
      if (entry.disconnectAt <= now) {
        this.disconnectNode(entry.outNode);
        entry.outNode = null;
      } else {
        this.dyingVoices[write++] = entry;
      }
    }
    this.dyingVoices.length = write;
  }

  private nextDyingFlushDelayMs(now: number): number {
    let earliest = Infinity;
    for (let i = 0; i < this.dyingVoices.length; i++) {
      const t = this.dyingVoices[i].disconnectAt;
      if (t < earliest) earliest = t;
    }
    if (!Number.isFinite(earliest)) return 25;
    return Math.max(20, Math.ceil((earliest - now) * 1000) + 15);
  }

  private armDyingFlush(delayMs: number): void {
    if (!this.ctx || this.ctx !== this.live || this.dyingVoices.length === 0) return;
    if (this.dyingTimer) return;
    const ms = Math.max(20, Math.ceil(delayMs));
    this.dyingTimer = setTimeout(() => {
      this.dyingTimer = null;
      this.pruneFinishedVoices();
    }, ms);
  }

  /**
   * Compact finished voices in-place (zero allocations) and explicitly disconnect
   * their terminal AudioNodes on the live AudioContext so native AudioGraphs never
   * keep pulling dead BiquadFilter/Gain/Panner chains on every 128-frame quantum.
   */
  pruneFinishedVoices(cutoff?: number): void {
    if (!this.ctx) return;
    const now = this.now;
    const live = this.ctx === this.live;
    const pruneBefore = cutoff ?? (live ? now - 0.03 : now);
    if (this.voices.length > 0) {
      let write = 0;
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i];
        if (v.end <= pruneBefore) {
          if (live) this.disconnectNode(v.outNode);
          v.outNode = null;
          v.gain = null;
          v.sources.length = 0;
        } else {
          this.voices[write++] = v;
        }
      }
      this.voices.length = write;
    }
    this.flushDyingVoices(now);
    if (live && this.dyingVoices.length > 0) {
      this.armDyingFlush(this.nextDyingFlushDelayMs(now));
    }
  }

  /**
   * Kick-keyed synthwave sidechain pump on pads & bass (`depth` 0..0.85, e.g. 0.5–0.72 = 6–11 dB).
   * Drums, leads, and SFX bypass `sidechainBus` so they punch cleanly through the breath!
   */
  sidechainPump(rawAt: number, depth: number, release = 0.17) {
    if (!this.ctx || !this.sidechainBus) return;
    const at = this.safeAt(rawAt);
    const scale = getActiveAudioConfig().soundtrack?.sidechainDepth ?? 1;
    const clamped = Math.max(0, Math.min(0.86, depth * scale));
    if (clamped <= 0.01) return;
    const floor = Math.max(0.14, 1 - clamped);
    const preAt = this.ctx === this.live ? Math.max(this.now, at - 0.002) : Math.max(0, at - 0.002);
    const tau = Math.max(0.025, release / 3);
    for (const bus of [this.sidechainBus, this.sidechainRevBus, this.sidechainEchoBus]) {
      if (!bus) continue;
      const g = bus.gain;
      try {
        const held = this.cancelSmooth(g, preAt);
        if (!held || !this.sidechainPrimed) g.setValueAtTime(1, preAt);
        g.linearRampToValueAtTime(floor, at + 0.008);
        g.setTargetAtTime(1, at + 0.014, tau);
      } catch {
        /* ignore minimal mock AudioParam */
      }
    }
    this.sidechainPrimed = true;
  }

  /**
   * Reserve a voice slot at `at..end` with overlap-aware concurrency tracking and
   * priority voice-stealing. Counts only voices overlapping `[at, end]` against
   * `MAX_VOICES` (56) so lookahead scheduling never starves active combat or steals
   * future-scheduled music notes, and protects sustained chord pads behind short tails.
   */
  private reserveVoice(
    at: number,
    end: number,
    priority: VoicePriority,
    soft?: boolean,
    sfxTier?: SfxTier,
    bus?: Bus
  ): TrackedVoice | null {
    const maxVoices = getActiveAudioConfig().buses.maxVoices;
    const live = this.ctx === this.live;
    // Prune completed voices (disconnecting live graph edges) before evaluating overlap
    if (this.voices.length > 16 || this.dyingVoices.length > 0) {
      this.pruneFinishedVoices(live ? this.now - 0.03 : at);
    }

    // Compute peak simultaneous polyphony over [at, end) via sweep-line so long sustained
    // chord pads spanning many sequential short SFX/notes are never dropped by cumulative counts.
    let touching = 0;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.at < end && v.end > at) touching += 1;
    }

    let overlapping = touching;
    if (touching >= maxVoices) {
      let running = 0;
      const events: { t: number; delta: number }[] = [];
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i];
        if (!(v.at < end && v.end > at)) continue;
        if (v.at <= at) {
          running += 1;
        } else {
          events.push({ t: v.at, delta: 1 });
        }
        if (v.end < end) {
          events.push({ t: v.end, delta: -1 });
        }
      }
      events.sort((a, b) => (a.t !== b.t ? a.t - b.t : a.delta - b.delta));
      let peak = running;
      for (let i = 0; i < events.length; i++) {
        running += events[i].delta;
        if (running > peak) peak = running;
      }
      overlapping = peak;
    }

    const hardCap = maxVoices * 4;
    if (overlapping >= maxVoices || this.voices.length >= hardCap) {
      if (soft && priority === 0 && overlapping >= maxVoices) return null;
      // Search for best steal candidate: prefer active overlapping voices (never future lookahead notes),
      // stealing short/SFX voices BEFORE sustained chord pads so heavy combat cascades never chop
      // the harmonic bed, then lowest priority first, then oldest.
      const pickVictim = (requireOverlapAndActive: boolean): number => {
        let bestIdx = -1;
        let bestPadRank = 2;
        for (let i = 0; i < this.voices.length; i++) {
          const v = this.voices[i];
          const isSustainedPad = v.bus !== 'sfx' && v.end - v.at > 0.85;
          const canSteal =
            v.priority < priority ||
            (priority >= 1 && v.priority === priority && (priority >= 2 || v.bus === 'sfx' || !isSustainedPad));
          if (!canSteal) continue;
          if (requireOverlapAndActive && !(v.at <= at + 0.015 && v.end > at)) continue;
          const padRank = isSustainedPad ? 1 : 0;
          if (
            bestIdx === -1 ||
            padRank < bestPadRank ||
            (padRank === bestPadRank && v.priority < this.voices[bestIdx].priority) ||
            (padRank === bestPadRank && v.priority === this.voices[bestIdx].priority && v.at < this.voices[bestIdx].at)
          ) {
            bestIdx = i;
            bestPadRank = padRank;
          }
        }
        return bestIdx;
      };

      let victimIdx = pickVictim(true);
      if (victimIdx === -1 && this.voices.length >= hardCap) {
        victimIdx = pickVictim(false);
      }

      if (victimIdx !== -1) {
        const victim = this.voices.splice(victimIdx, 1)[0];
        this.stealVoice(victim, at);
      } else if (overlapping >= maxVoices * 2 || this.voices.length >= hardCap || priority < 2) {
        return null;
      }
    }
    const entry: TrackedVoice = { at, end, priority, bus, gain: null, outNode: null, sources: [] };
    this.voices.push(entry);
    this.voiceCount += 1;
    if (sfxTier) {
      this.tierStats[sfxTier].count += 1;
      this.tierStats[sfxTier].lastAt = at;
    }
    return entry;
  }

  /** Smoothly fade out and stop active/scheduled music voices (keeps SFX untouched). */
  fadeOutMusicVoices(fadeSec = 0.035) {
    if (!this.ctx || this.voices.length === 0) return;
    const now = this.now;
    const live = this.ctx === this.live;
    const dur = Math.max(0.01, fadeSec);
    let write = 0;
    let queuedDying = false;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.bus === 'sfx') {
        if (v.end > now) {
          this.voices[write++] = v;
        } else {
          if (live) this.disconnectNode(v.outNode);
          v.outNode = null;
          v.gain = null;
          v.sources.length = 0;
        }
        continue;
      }
      if (v.end <= now) {
        if (live) this.disconnectNode(v.outNode);
        v.outNode = null;
        v.gain = null;
        v.sources.length = 0;
        continue;
      }
      if (v.gain) {
        try {
          const g = v.gain.gain;
          if (v.at >= now) {
            g.cancelScheduledValues(now);
            g.setValueAtTime(0.0001, now);
          } else {
            const held = this.cancelSmooth(g, now);
            if (!held) g.setValueAtTime(Math.max(0.0001, g.value || 0.0001), now);
            g.linearRampToValueAtTime(0.0001, now + dur);
          }
        } catch {
          /* ignore mock AudioParam limitations */
        }
      }
      for (const src of v.sources) {
        try {
          src.stop(now + dur + 0.006);
        } catch {
          /* already stopped */
        }
      }
      if (live && v.outNode) {
        this.dyingVoices.push({ disconnectAt: now + dur + 0.025, outNode: v.outNode });
        queuedDying = true;
      }
      v.outNode = null;
      v.gain = null;
      v.sources.length = 0;
    }
    this.voices.length = write;
    if (queuedDying) this.armDyingFlush((dur + 0.04) * 1000);
  }

  private stealVoice(victim: TrackedVoice, at: number) {
    this.stolenVoices += 1;
    const fadeSec = 0.008;
    if (victim.gain) {
      try {
        const g = victim.gain.gain;
        const held = this.cancelSmooth(g, at);
        if (!held) g.setValueAtTime(Math.max(0.0001, g.value || 0.0001), at);
        g.linearRampToValueAtTime(0.0001, at + fadeSec);
      } catch {
        /* ignore mock AudioParam limitations */
      }
    }
    for (const src of victim.sources) {
      try {
        src.stop(at + fadeSec + 0.002);
      } catch {
        /* already stopped */
      }
    }
    if (this.ctx === this.live && victim.outNode) {
      const disconnectAt = Math.max(this.now, at) + fadeSec + 0.02;
      this.dyingVoices.push({ disconnectAt, outNode: victim.outNode });
      this.armDyingFlush((disconnectAt - this.now) * 1000 + 15);
    }
    victim.outNode = null;
    victim.gain = null;
    victim.sources.length = 0;
  }

  /** Voices sounding or scheduled right now */
  get activeVoices(): number {
    const now = this.now;
    let count = 0;
    for (let i = 0; i < this.voices.length; i++) {
      if (this.voices[i].end > now) count += 1;
    }
    return count;
  }

  /** Close or open the music's low-pass (pause, danger, the shop) over `glide` seconds. */
  setMusicFilter(hz: number, glide = 0.4) {
    if (!this.ctx || !this.musicFilter) return;
    const targetHz = Math.max(200, Math.min(18000, hz));
    const tau = Math.max(0.01, glide / 3);
    this.musicFilter.frequency.setTargetAtTime(targetHz, this.now, tau);
    if (this.musicHallFilter) this.musicHallFilter.frequency.setTargetAtTime(targetHz, this.now, tau);
  }

  /** Music level, 0..1 (quieter when paused or in the shop). */
  setMusicLevel(level: number, glide = 0.4) {
    this.currentMusicLevel = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.musicBus) return;
    const cfg = getActiveAudioConfig();
    const targetGain = cfg.buses.musicBusGain * cfg.volumes.music * this.currentMusicLevel;
    const tau = Math.max(0.01, glide / 3);
    this.musicBus.gain.setTargetAtTime(targetGain, this.now, tau);
    if (this.musicHallLevel) this.musicHallLevel.gain.setTargetAtTime(targetGain, this.now, tau);
  }

  /** Dip the music under a big sound and let it swell back smoothly without combat-cascade chopping. */
  duck(depth: number, rawAt: number, release = 0.5) {
    if (!this.ctx || !this.duckGain) return;
    const at = this.safeAt(rawAt);
    const dcfg = getActiveAudioConfig().ducking;
    const scaledDepth = Math.max(0, Math.min(0.95, depth * dcfg.musicDuckScale));
    if (scaledDepth <= 0.001) return;
    const scaledRelease = Math.max(0.05, release * dcfg.musicDuckReleaseScale);
    // Coalesce rapid/out-of-order combat ducks: never let a shallower cue cut off an active deeper duck
    // or wipe out an already-scheduled deeper future impact duck.
    if (at >= this.lastMusicDuckAt - 0.01 && at <= this.lastMusicDuckEnd - 0.04 && scaledDepth < this.lastMusicDuckDepth * 0.9) {
      return;
    }
    if (at < this.lastMusicDuckAt - 0.005 && scaledDepth <= this.lastMusicDuckDepth) {
      return;
    }
    this.lastMusicDuckAt = at;
    this.lastMusicDuckEnd = Math.max(this.lastMusicDuckEnd, at + 0.07 + scaledRelease);
    this.lastMusicDuckDepth = scaledDepth;

    const floor = Math.max(0.05, 1 - scaledDepth);
    const tau = Math.max(0.025, scaledRelease / 3);
    for (const node of [this.duckGain, this.musicHallDuck]) {
      if (!node) continue;
      const g = node.gain;
      if (!this.cancelSmooth(g, at) && typeof g.setValueAtTime === 'function') {
        const cur = typeof g.value === 'number' && Number.isFinite(g.value) ? g.value : 1;
        g.setValueAtTime(Math.max(0.05, cur), at);
      }
      g.setTargetAtTime(floor, at, 0.014);
      g.setTargetAtTime(1, at + 0.07, tau);
    }
  }

  /**
   * Dip Tier B & C SFX (plus low-priority biome ambience -12 dB) under Tier S / A hits.
   * Tier S passes depth ~0.65 (-9 dB on B/C); Tier A passes depth ~0.37 (-4 dB on B/C).
   */
  duckSfx(depth: number, rawAt: number, release = 0.35) {
    if (!this.ctx) return;
    const at = this.safeAt(rawAt);
    const dcfg = getActiveAudioConfig().ducking;
    const clamped = Math.max(0, Math.min(0.85, depth * dcfg.sfxDuckScale));
    const scaledRelease = Math.max(0.05, release * dcfg.sfxDuckReleaseScale);
    if (at >= this.lastSfxDuckAt - 0.01 && at <= this.lastSfxDuckEnd - 0.03 && clamped < this.lastSfxDuckDepth * 0.9) {
      return;
    }
    if (at < this.lastSfxDuckAt - 0.005 && clamped <= this.lastSfxDuckDepth) {
      return;
    }
    this.lastSfxDuckAt = at;
    this.lastSfxDuckEnd = Math.max(this.lastSfxDuckEnd, at + 0.05 + scaledRelease);
    this.lastSfxDuckDepth = clamped;

    if (this.sfxDuckGain && clamped > 0.001) {
      const g = this.sfxDuckGain.gain;
      if (!this.cancelSmooth(g, at) && typeof g.setValueAtTime === 'function') {
        const cur = typeof g.value === 'number' && Number.isFinite(g.value) ? g.value : 1;
        g.setValueAtTime(Math.max(0.05, cur), at);
      }
      g.setTargetAtTime(Math.max(0.15, 1 - clamped), at, 0.01);
      g.setTargetAtTime(1, at + 0.05, Math.max(0.025, scaledRelease / 3));
    }
    const ambClamped = Math.max(0, Math.min(0.85, depth * dcfg.ambienceDuckScale));
    if (this.ambienceDuckGain && ambClamped > 0.001) {
      const ag = this.ambienceDuckGain.gain;
      if (!this.cancelSmooth(ag, at) && typeof ag.setValueAtTime === 'function') {
        const cur = typeof ag.value === 'number' && Number.isFinite(ag.value) ? ag.value : 1;
        ag.setValueAtTime(Math.max(0.05, cur), at);
      }
      // Ambience sits at lowest priority: dips up to -12 dB (0.25) under Tier S/A cues
      ag.setTargetAtTime(Math.max(0.25, 1 - ambClamped * 1.15), at, 0.012);
      ag.setTargetAtTime(1, at + 0.08, Math.max(0.04, scaledRelease / 2.5));
    }
  }

  /** Echo repeats on the beat (music bus only): call when the tempo changes. */
  setEchoTime(seconds: number) {
    const clamped = Math.max(0.05, Math.min(1.4, seconds));
    this.lastEchoSeconds = clamped;
    if (!this.ctx) return;
    for (const echo of this.echoes) echo.delayTime.setTargetAtTime(clamped, this.now, 0.05);
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  private getPulseWave(ctx: Ctx, duty: Duty): PeriodicWave {
    const existing = this.pulseWaves.get(duty);
    if (existing) return existing;
    const N = 48;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    for (let n = 1; n < N; n++) {
      real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty) * Math.cos(n * Math.PI * duty);
      imag[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty) * Math.sin(n * Math.PI * duty);
    }
    const wave = ctx.createPeriodicWave(real, imag);
    this.pulseWaves.set(duty, wave);
    return wave;
  }

  private getWaveVoice(ctx: Ctx): PeriodicWave {
    if (this.waveVoice) return this.waveVoice;
    // 4-bit wavetable: a soft, slightly buzzy triangle (classic GB bass)
    const table = [0, 2, 4, 6, 8, 10, 12, 14, 15, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 1, 1, 0, 0, 0, 0];
    const samples = table.map(v => v / 7.5 - 1);
    const H = 16;
    const re = new Float32Array(H);
    const im = new Float32Array(H);
    for (let k = 1; k < H; k++) {
      let a = 0;
      let b = 0;
      samples.forEach((x, i) => {
        const ph = (2 * Math.PI * k * i) / samples.length;
        a += x * Math.cos(ph);
        b += x * Math.sin(ph);
      });
      re[k] = a / samples.length;
      im[k] = b / samples.length;
    }
    this.waveVoice = ctx.createPeriodicWave(re, im);
    return this.waveVoice;
  }

  private getNoiseBuffer(ctx: Ctx, short: boolean): AudioBuffer {
    if (short && this.noiseShort) return this.noiseShort;
    if (!short && this.noiseLong) return this.noiseLong;
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lfsr = 0x7fff;
    const stepEvery = 4;
    let out = 1;
    for (let i = 0; i < len; i++) {
      if (i % stepEvery === 0) {
        const bit = (lfsr ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        if (short) lfsr = (lfsr & ~(1 << 6)) | (bit << 6);
        out = lfsr & 1 ? 1 : -1;
      }
      data[i] = out;
    }
    if (short) this.noiseShort = buf;
    else this.noiseLong = buf;
    return buf;
  }

  private buildWaves(ctx: Ctx) {
    // Pulse via Fourier series of a rectangular wave
    for (const duty of [0.125, 0.25, 0.5, 0.75] as Duty[]) {
      this.getPulseWave(ctx, duty);
    }
    this.getWaveVoice(ctx);
    this.getNoiseBuffer(ctx, false);
    this.getNoiseBuffer(ctx, true);
  }

  /** Schedule a tone. Returns nothing; nodes clean themselves up. */
  tone(opts: {
    voice: 'pulse1' | 'pulse2' | 'wave';
    freq: number;
    at: number;
    dur: number;
    vol?: number;
    duty?: Duty;
    slideTo?: number;
    vibrato?: number;
    bus?: Bus;
    space?: Space;
    tier?: SfxTier;
    priority?: VoicePriority;
    pan?: number;
    soft?: boolean;
    decay?: number; // 0..1, how much the envelope falls over the note
  }) {
    const ctx = this.ctx;
    if (
      !ctx ||
      !Number.isFinite(opts.freq) ||
      opts.freq <= 0 ||
      !Number.isFinite(opts.dur) ||
      opts.dur <= 0
    ) {
      return;
    }
    const dur = Math.max(0.004, opts.dur);
    const sfxTier = opts.bus === 'sfx' ? (opts.tier ?? 'B') : undefined;
    const space = resolveSpace(opts.bus, opts.space, undefined, sfxTier);
    const bus = this.input(opts.bus, space, sfxTier);
    if (!bus) return;
    const at = this.safeAt(opts.at);
    const priority: VoicePriority = opts.priority ?? (sfxTier ? SFX_TIER_PRIORITY[sfxTier] : opts.soft ? 0 : 1);
    const slot = this.reserveVoice(at, at + dur, priority, opts.soft, sfxTier, opts.bus);
    if (!slot) return;
    const osc = ctx.createOscillator();
    const wave = opts.voice === 'wave' ? this.getWaveVoice(ctx) : this.getPulseWave(ctx, opts.duty ?? 0.5);
    if (wave) osc.setPeriodicWave(wave);
    const maxOscHz = getActiveAudioConfig().buses.maxOscFreqHz;
    const freq = Math.min(maxOscHz, Math.max(20, opts.freq));
    osc.frequency.setValueAtTime(freq, at);
    if (opts.slideTo !== undefined && Number.isFinite(opts.slideTo) && opts.slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.min(maxOscHz, Math.max(20, opts.slideTo)), at + dur);
    }
    const sources: AudioScheduledSourceNode[] = [osc];
    if (opts.vibrato && Number.isFinite(opts.vibrato) && opts.vibrato > 0) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 5.5;
      lfoGain.gain.value = freq * opts.vibrato;
      lfo.connect(lfoGain).connect(osc.frequency);
      lfo.start(at + Math.min(0.12, dur / 2));
      lfo.stop(at + dur + 0.05);
      sources.push(lfo);
    }
    const g = ctx.createGain();
    const rawVol = opts.vol !== undefined && Number.isFinite(opts.vol) ? Math.max(0, opts.vol) : 0.5;
    let v = rawVol * (opts.voice === 'wave' ? 0.9 : 0.35);
    const isMusicPulse = opts.bus !== 'sfx' && (opts.voice === 'pulse1' || opts.voice === 'pulse2');
    const mb = getActiveAudioConfig().musicBalance;
    if (isMusicPulse && mb.chipLeadTame > 0) {
      // Fletcher-Munson upper-register rolloff (trims piercing C5-E6 energy while preserving warm mids)
      const octAboveA4 = Math.max(0, Math.log2(Math.max(20, freq) / 440));
      const regComp = 1 / (1 + mb.chipLeadTame * 0.45 * octAboveA4);
      v *= regComp;
    }
    const decay = opts.decay !== undefined && Number.isFinite(opts.decay) ? Math.max(0, Math.min(1, opts.decay)) : 0.35;
    const attackEnd = Math.min(0.005, dur * 0.35);
    const sustainEnd = Math.max(attackEnd + 0.001, Math.min(dur * 0.85, dur - 0.001));
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, v), at + attackEnd);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, v * (1 - decay)), at + sustainEnd);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    if (isMusicPulse && mb.chipLeadLpfHz < 16000) {
      const leadLp = ctx.createBiquadFilter();
      leadLp.type = 'lowpass';
      leadLp.frequency.value = Math.max(800, mb.chipLeadLpfHz);
      leadLp.Q.value = 0.6;
      osc.connect(leadLp).connect(g);
    } else {
      osc.connect(g);
    }
    const outNode = this.out(ctx, g, bus, opts.pan);
    osc.start(at);
    osc.stop(at + dur + 0.02);
    slot.gain = g;
    slot.outNode = outNode;
    slot.sources = sources;
  }

  private out(ctx: Ctx, node: AudioNode, dest: AudioNode, pan?: number): AudioNode {
    if (pan && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p).connect(dest);
      return p;
    }
    node.connect(dest);
    return node;
  }

  /** Play one note of an instrument patch. */
  play(
    p: Patch,
    o: {
      freq: number;
      at: number;
      dur: number;
      vol?: number;
      pan?: number;
      bus?: Bus;
      space?: Space;
      tier?: SfxTier;
      priority?: VoicePriority;
      slideTo?: number;
      /** Portamento start frequency (Hz): glides smoothly into `freq` over `slideDur` seconds. */
      slideFrom?: number;
      slideDur?: number;
      /** Optional dynamic low-pass ceiling override (Hz) for form-sculpting sweeps & weapon scaling. */
      lpHz?: number;
      /** Fine analog tape/chorus tuning offset in cents. */
      detuneCents?: number;
      /** Route music voice through the kick-pumped sidechain sub-bus. */
      sidechain?: boolean;
      soft?: boolean;
    }
  ) {
    const ctx = this.ctx;
    if (!ctx || !Number.isFinite(o.freq) || o.freq <= 0 || !Number.isFinite(o.dur) || o.dur <= 0) return;
    const safeDur = Math.max(0.004, o.dur);
    const sfxTier = o.bus === 'sfx' ? (o.tier ?? 'B') : undefined;
    const space = resolveSpace(o.bus, o.space, p.space, sfxTier);
    const dest = this.input(o.bus, space, sfxTier, o.sidechain);
    if (!dest) return;
    const at = this.safeAt(o.at);
    const maxOscHz = getActiveAudioConfig().buses.maxOscFreqHz;
    const freq = Math.min(maxOscHz, Math.max(20, o.freq));
    const plucked = p.s === 0;
    // honor o.dur for plucked (s === 0) notes so short taps/coins end crisply without smearing chains
    const decay = plucked ? Math.min(p.d, safeDur) : p.d;
    const hold = plucked ? decay : Math.max(p.a, safeDur);
    const releaseAt = at + hold;
    const end = plucked ? at + p.a + decay * 1.15 + 0.025 : releaseAt + p.r + 0.03;
    const priority: VoicePriority = o.priority ?? (sfxTier ? SFX_TIER_PRIORITY[sfxTier] : o.soft ? 0 : 1);
    const slot = this.reserveVoice(at, end, priority, o.soft, sfxTier, o.bus);
    if (!slot) return;
    const volScale = o.vol !== undefined && Number.isFinite(o.vol) ? Math.max(0, o.vol) : 1;
    const peak = Math.max(0.0001, volScale * p.vol);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + p.a);
    g.gain.setTargetAtTime(plucked ? 0.0001 : peak * p.s, at + p.a, Math.max(0.005, decay / 3.5));
    if (!plucked) g.gain.setTargetAtTime(0.0001, releaseAt, Math.max(0.005, p.r / 4));

    const sources: OscillatorNode[] = [];
    const maxPartialHz = Math.min(9000, ctx.sampleRate * 0.42);
    const hasPartials = Boolean(p.partials && p.partials.some(([ratio]) => freq * ratio < maxPartialHz));
    const needsMixBus = Boolean(p.detune) || hasPartials;
    let stageTarget: AudioNode = g;
    if (p.lp || (o.lpHz !== undefined && o.lpHz < 16000)) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      const patchBase = p.lp ? Math.max(120, Math.min(16000, p.lp.track ? p.lp.hz * freq : p.lp.hz)) : 16000;
      const base = o.lpHz !== undefined ? Math.max(120, Math.min(patchBase, o.lpHz)) : patchBase;
      f.Q.value = p.lp?.q ?? 0.7;
      if (p.lp?.env) {
        // When an explicit warmth ceiling `o.lpHz` is supplied (Synthwave SFX / pads / stings),
        // cap the filter envelope onset cleanly so resonant plucks never spike 4-5x past velvet ceilings.
        const envCeiling = o.lpHz !== undefined ? Math.min(16000, o.lpHz * 1.45) : 16000;
        const envPeak = Math.min(envCeiling, base * (1 + p.lp.env));
        f.frequency.setValueAtTime(envPeak, at);
        f.frequency.setTargetAtTime(base, at, Math.max(0.01, (p.lp.decay ?? decay) / 3));
      } else f.frequency.value = base;
      f.connect(g);
      stageTarget = f;
    }
    let oscTarget: AudioNode = stageTarget;
    if (needsMixBus) {
      const pre = ctx.createGain();
      pre.gain.value = p.detune ? 0.7 : 1;
      pre.connect(stageTarget);
      oscTarget = pre;
    }
    const add = (f: number, gain: number, detune = 0, sine = false) => {
      const osc = ctx.createOscillator();
      if (sine || p.osc === 'sine') osc.type = 'sine';
      else if (p.osc === 'pulse' || p.osc === 'wave') {
        const wave = p.osc === 'wave' ? this.getWaveVoice(ctx) : this.getPulseWave(ctx, p.duty ?? 0.5);
        if (wave) osc.setPeriodicWave(wave);
      } else osc.type = p.osc;
      const fineDetune = detune + (o.detuneCents ?? 0);
      if (o.slideFrom !== undefined && Number.isFinite(o.slideFrom) && o.slideFrom > 20 && Math.abs(o.slideFrom - freq) > 0.5) {
        const startF = Math.min(maxOscHz, Math.max(20, (o.slideFrom * f) / freq));
        const slideDur = o.slideDur !== undefined && Number.isFinite(o.slideDur) ? o.slideDur : 0.055;
        osc.frequency.setValueAtTime(startF, at);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f), at + Math.max(0.015, slideDur));
      } else {
        osc.frequency.setValueAtTime(f, at);
      }
      if (o.slideTo !== undefined && Number.isFinite(o.slideTo) && o.slideTo > 0) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.min(maxOscHz, Math.max(20, (o.slideTo * f) / freq)),
          at + Math.max(0.015, safeDur)
        );
      }
      if (fineDetune) osc.detune.value = fineDetune;
      if (gain === 1) osc.connect(oscTarget);
      else {
        const og = ctx.createGain();
        og.gain.value = gain;
        osc.connect(og).connect(oscTarget);
      }
      sources.push(osc);
      return osc;
    };
    const carrier = add(freq, 1);
    if (p.detune) add(freq, 1, p.detune);
    for (const [ratio, gain] of p.partials ?? []) if (freq * ratio < maxPartialHz) add(freq * ratio, gain, 0, true);
    if (p.fm) {
      // Nyquist FM safety guard: taper modulation index cleanly as modFreq approaches 0.35*sr,
      // and skip creating the FM modulator entirely whenever modFreq >= 0.42*sr to eliminate aliasing.
      const modFreq = freq * p.fm.ratio;
      const nyqHard = ctx.sampleRate * 0.42;
      if (modFreq < nyqHard) {
        const nyqStart = ctx.sampleRate * 0.2;
        const nyqKnee = ctx.sampleRate * 0.35;
        let fmScale = 1;
        if (modFreq >= nyqKnee) {
          fmScale = Math.max(0, ((nyqHard - modFreq) / Math.max(1, nyqHard - nyqKnee)) * 0.15);
        } else if (modFreq > nyqStart) {
          fmScale = 1 - 0.85 * ((modFreq - nyqStart) / Math.max(1, nyqKnee - nyqStart));
        }
        const effectiveIndex = p.fm.index * fmScale;
        if (effectiveIndex > 0.001) {
          const mod = ctx.createOscillator();
          mod.type = 'sine';
          mod.frequency.setValueAtTime(modFreq, at);
          const depth = ctx.createGain();
          depth.gain.setValueAtTime(freq * effectiveIndex, at);
          depth.gain.setTargetAtTime(freq * effectiveIndex * 0.08, at, Math.max(0.01, p.fm.decay / 3));
          mod.connect(depth).connect(carrier.frequency);
          sources.push(mod);
        }
      }
    }
    if (p.vibrato) {
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = 5.2;
      depth.gain.value = freq * p.vibrato;
      lfo.connect(depth).connect(carrier.frequency);
      sources.push(lfo);
    }
    const outNode = this.out(ctx, g, dest, o.pan);
    for (const src of sources) {
      src.start(at);
      src.stop(end);
    }
    slot.gain = g;
    slot.outNode = outNode;
    slot.sources = sources;
  }

  noise(opts: {
    at: number;
    dur: number;
    vol?: number;
    short?: boolean;
    bus?: Bus;
    space?: Space;
    tier?: SfxTier;
    priority?: VoicePriority;
    pan?: number;
    filter?: number;
    sweepTo?: number;
    /** bandpass (default), or everything above / below `filter` */
    type?: 'bandpass' | 'highpass' | 'lowpass';
    /** Fade in over this many seconds (risers) instead of starting at full */
    attack?: number;
    soft?: boolean;
  }) {
    const ctx = this.ctx;
    if (!ctx || !Number.isFinite(opts.dur) || opts.dur <= 0) return;
    const dur = Math.max(0.004, opts.dur);
    const buf = this.getNoiseBuffer(ctx, Boolean(opts.short));
    const sfxTier = opts.bus === 'sfx' ? (opts.tier ?? 'B') : undefined;
    const space = resolveSpace(opts.bus, opts.space, undefined, sfxTier);
    const bus = this.input(opts.bus, space, sfxTier);
    if (!buf || !bus) return;
    const at = this.safeAt(opts.at);
    const priority: VoicePriority = opts.priority ?? (sfxTier ? SFX_TIER_PRIORITY[sfxTier] : opts.soft ? 0 : 1);
    const slot = this.reserveVoice(at, at + dur, priority, opts.soft, sfxTier, opts.bus);
    if (!slot) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    const filterHz =
      opts.filter !== undefined && Number.isFinite(opts.filter) && opts.filter > 0 ? opts.filter : 3000;
    f.frequency.setValueAtTime(Math.max(20, Math.min(20000, filterHz)), at);
    if (opts.sweepTo !== undefined && Number.isFinite(opts.sweepTo) && opts.sweepTo > 0) {
      f.frequency.exponentialRampToValueAtTime(Math.max(20, Math.min(20000, opts.sweepTo)), at + dur);
    }
    f.Q.value = 0.7;
    const g = ctx.createGain();
    const rawVol = opts.vol !== undefined && Number.isFinite(opts.vol) ? Math.max(0, opts.vol) : 0.4;
    const v = Math.max(0.0001, rawVol * 0.5);
    const attack =
      opts.attack !== undefined && Number.isFinite(opts.attack) && opts.attack > 0
        ? Math.min(opts.attack, dur * 0.95)
        : 0;
    if (attack > 0) {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(v, at + attack);
      g.gain.setTargetAtTime(0.0001, at + attack, 0.02);
    } else {
      g.gain.setValueAtTime(v, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    }
    src.connect(f).connect(g);
    const outNode = this.out(ctx, g, bus, opts.pan);
    src.start(at, Math.random() * 0.5);
    src.stop(at + dur + 0.02);
    slot.gain = g;
    slot.outNode = outNode;
    slot.sources = [src];
  }

  /**
   * Tap the mastered output bus into a Web Audio `MediaStream` for on-device
   * Highlight Video Capture (zero extra `AudioContext` instances created).
   */
  tapAudioStream(): { stream: MediaStream; disconnect: () => void } | null {
    this.ensure();
    const ctx = this.ctx as (AudioContext & {
      createMediaStreamDestination?: () => MediaStreamAudioDestinationNode;
    }) | null;
    if (!ctx || !this.monitorGain || typeof ctx.createMediaStreamDestination !== 'function') {
      return null;
    }
    try {
      const dest = ctx.createMediaStreamDestination();
      this.monitorGain.connect(dest);
      return {
        stream: dest.stream,
        disconnect: () => {
          try {
            this.monitorGain?.disconnect(dest);
          } catch {
            // already disconnected
          }
        },
      };
    } catch {
      return null;
    }
  }
}

export const chip = new Chip();

registerAudioEngineSync((cfg) => {
  chip.applyAudioConfig(cfg);
});
