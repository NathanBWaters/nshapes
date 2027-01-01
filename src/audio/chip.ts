/**
 * Game Boy–style Web Audio sound chip + 4-tier SFX priority bus, voice stealing,
 * sidechain pump, deferred reverb warmup, and phone-speaker-safe mastering.
 */
import { Platform } from 'react-native';
import { getIsAppActive } from '@/utils/appLifecycle';
import { getActiveAudioConfig, registerAudioEngineSync, type AudioConfig } from './config';
import { FACTORY_AUDIO_CONFIG } from './defaults';
import { audioFlags } from './settings';
import type { Bus, Duty, MonitorMode, Patch, SfxTier, Space, Voice, VoicePriority } from './types';

export type { Bus, Duty, MonitorMode, Patch, SfxTier, Space, Voice, VoicePriority };

/** Idle silence window (ms) before suspending live hardware CoreAudio when no music or ambience is active. */
export const IDLE_AUDIO_SUSPEND_MS = 2500;
/** Trimmed live mobile hall reverb impulse length (s): ~45% less FFT convolver CPU on phones with lush tail. */
export const MOBILE_LIVE_HALL_SECONDS = 0.9;

const isMobileDevice = (): boolean =>
  Platform.OS !== 'web' ||
  (typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent ?? ''));

const parseUnmuteQueryParam = (): boolean => {
  if (typeof window === 'undefined' || typeof window.location?.search !== 'string') return false;
  const search = window.location.search;
  if (!search) return false;
  try {
    const params = new URLSearchParams(search);
    const unmute = params.get('unmuteAudio')?.toLowerCase();
    if (unmute === '1' || unmute === 'true') return true;
    const audio = params.get('audio')?.toLowerCase();
    if (audio === 'unmuted' || audio === 'live') return true;
  } catch { /* ignore */ }
  return false;
};

/**
 * Detect automated/headless test browsers (Playwright Chromium/WebKit, agent-browser,
 * Selenium, HeadlessChrome) so live speaker output is muted at the final destination
 * sink without disabling Web Audio DSP, AnalyserNode meters, tapAudioStream(), or
 * OfflineAudioContext rendering.
 *
 * Escape hatches when intentionally listening in an automated browser:
 * - URL query: `?unmuteAudio=1` or `?audio=unmuted`
 * - Global flag: `window.__TRIOEVO_ALLOW_AUTOMATED_AUDIO__ = true`
 * - Env var: `TRIOEVO_TEST_AUDIO=1` (forwarded as `EXPO_PUBLIC_ALLOW_TEST_AUDIO=1`)
 * - Runtime API: `chip.setSpeakerOutputMuted(false)`
 */
export const shouldMuteLiveSpeakerOutput = (): boolean => {
  if (Platform.OS !== 'web') return false;
  if (typeof process !== 'undefined' && process.env && process.env.EXPO_PUBLIC_ALLOW_TEST_AUDIO === '1') return false;
  const w = typeof window !== 'undefined'
    ? (window as unknown as {
        __TRIOEVO_ALLOW_AUTOMATED_AUDIO__?: boolean;
        __TRIOEVO_MUTE_SPEAKER__?: boolean;
      })
    : null;
  if (w?.__TRIOEVO_ALLOW_AUTOMATED_AUDIO__ === true || parseUnmuteQueryParam()) return false;
  if (w?.__TRIOEVO_MUTE_SPEAKER__ === true) return true;
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as { webdriver?: boolean; userAgent?: string };
  if (nav.webdriver === true) return true;
  if (typeof nav.userAgent === 'string' && /HeadlessChrome/i.test(nav.userAgent)) return true;
  return false;
};

const MUSIC_SPACES: Space[] = ['dry', 'room', 'hall', 'echo'];
const SFX_TIERS: SfxTier[] = ['S', 'A', 'B', 'C'];
const MUSIC_SENDS: Record<Space, [number, number]> = {
  ...FACTORY_AUDIO_CONFIG.space.musicSends,
  sfxRoom: FACTORY_AUDIO_CONFIG.space.musicSends.room,
};
export const SFX_TIER_PRIORITY: Record<SfxTier, VoicePriority> = { S: 3, A: 2, B: 1, C: 0 };
export const REVERB_SECONDS = {
  hall: FACTORY_AUDIO_CONFIG.space.hallSeconds,
  sfxRoom: FACTORY_AUDIO_CONFIG.space.sfxRoomSeconds,
} as const;
export const SOFT_CLIP_CEILING = Math.pow(10, -0.45 / 20);
export const MASTER_BUS = { ...FACTORY_AUDIO_CONFIG.master, softClipSamples: 4096 } as const;

export const foldFreq = (freq: number, maxHz = 2600): number => {
  if (!Number.isFinite(freq) || freq <= 0 || maxHz <= 0) return freq;
  let f = freq;
  while (f > maxHz) f /= 2;
  return f;
};

export const makeSoftClipCurve = (samples: number = MASTER_BUS.softClipSamples, drive: number = MASTER_BUS.softClipDrive): Float32Array<ArrayBuffer> => {
  const n = Number.isFinite(samples) ? Math.max(1, Math.floor(samples)) : MASTER_BUS.softClipSamples;
  const d = Number.isFinite(drive) ? Math.max(0, drive) : MASTER_BUS.softClipDrive;
  const curve = new Float32Array(n);
  if (n === 1) { curve[0] = 0; return curve; }
  const norm = Math.tanh(d);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = norm > 1e-6 ? (Math.tanh(d * x) / norm) * SOFT_CLIP_CEILING : x * SOFT_CLIP_CEILING;
  }
  return curve;
};

export const makeNativeLimiterCurve = (
  thresholdDb: number = MASTER_BUS.limiterThreshold,
  kneeDb: number = MASTER_BUS.limiterKnee,
  ratio: number = MASTER_BUS.limiterRatio,
  softClipDrive: number = MASTER_BUS.softClipDrive,
  samples: number = MASTER_BUS.softClipSamples,
): Float32Array<ArrayBuffer> => {
  const n = Number.isFinite(samples) ? Math.max(256, Math.floor(samples)) : MASTER_BUS.softClipSamples;
  const thDb = Number.isFinite(thresholdDb) ? Math.max(-30, Math.min(0, thresholdDb)) : MASTER_BUS.limiterThreshold;
  const knDb = Number.isFinite(kneeDb) ? Math.max(0, Math.min(30, kneeDb)) : MASTER_BUS.limiterKnee;
  const rat = Number.isFinite(ratio) ? Math.max(1, Math.min(20, ratio)) : MASTER_BUS.limiterRatio;
  const drive = Number.isFinite(softClipDrive) ? Math.max(0.2, softClipDrive) : MASTER_BUS.softClipDrive;
  const curve = new Float32Array(n);
  const normDrive = Math.tanh(drive);
  const halfKnee = knDb * 0.5;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const absX = Math.abs(x);
    if (absX < 1e-7) { curve[i] = 0; continue; }
    const sign = x < 0 ? -1 : 1;
    const xDb = 20 * Math.log10(absX);
    let yDb = xDb;
    if (knDb > 0.01 && xDb > thDb - halfKnee && xDb < thDb + halfKnee) {
      const delta = xDb - thDb + halfKnee;
      yDb = xDb + ((1 / rat - 1) * delta * delta) / (2 * knDb);
    } else if (xDb >= thDb + halfKnee) {
      yDb = thDb + (xDb - thDb) / rat;
    }
    const limited = Math.pow(10, yDb / 20);
    const shaped = normDrive > 1e-6 ? (Math.tanh(drive * limited) / normDrive) * SOFT_CLIP_CEILING : limited * SOFT_CLIP_CEILING;
    curve[i] = sign * Math.min(SOFT_CLIP_CEILING, shaped);
  }
  return curve;
};

let cachedSoftClipCurve: Float32Array<ArrayBuffer> | null = null;
const getDefaultSoftClipCurve = (): Float32Array<ArrayBuffer> => (cachedSoftClipCurve ??= makeSoftClipCurve());
const nativeLimiterSig = (m: AudioConfig['master']): string =>
  `${m.limiterThreshold}:${m.limiterKnee}:${m.limiterRatio}:${m.softClipDrive}`;

type Ctx = BaseAudioContext;
interface TrackedVoice {
  at: number; end: number; priority: VoicePriority; bus?: Bus;
  gain: GainNode | null; outNode: AudioNode | null; sources: AudioScheduledSourceNode[];
}
interface DyingVoice { disconnectAt: number; outNode: AudioNode | null }
interface DuckState { at: number; end: number; depth: number }
export interface SamplerStats {
  ready: boolean; bypassed: boolean; bakedDrums: number; bakedInstruments: number;
  bakedHits: number; liveFallbacks: number; bakeMs: number; bakeChannels: number; bakeBatches: number;
}
export interface DryWaveCache {
  pulseWaves: Map<Duty, PeriodicWave>; waveVoice: PeriodicWave | null;
  noiseLong: AudioBuffer | null; noiseShort: AudioBuffer | null;
}
export const createDryWaveCache = (): DryWaveCache => ({
  pulseWaves: new Map(), waveVoice: null, noiseLong: null, noiseShort: null,
});
export interface MasterHealthResult { healthy: boolean; healed: boolean; reason?: string }
export interface ChipDiagnostics {
  activeVoices: number; maxVoices: number; stolenVoices: number; voiceCount: number;
  masterHealCount: number;
  monitorMode: MonitorMode; rms: number; peak: number;
  tiers: Record<SfxTier, { count: number; recent: boolean }>;
  sampler?: SamplerStats;
}

type LiveWarmHook = (ctx: AudioContext) => void;
type SamplerStatsHook = () => SamplerStats;
const liveWarmHooks = new Set<LiveWarmHook>();
let samplerStatsHook: SamplerStatsHook | null = null;
export const registerLiveWarmHook = (fn: LiveWarmHook): (() => void) => {
  liveWarmHooks.add(fn);
  return () => { liveWarmHooks.delete(fn); };
};
export const registerSamplerStatsHook = (fn: SamplerStatsHook | null): void => {
  samplerStatsHook = fn;
};

interface NativeAudioEventSubscription {
  remove?: () => void;
}
interface NativeAudioModuleLike {
  AudioContext?: new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext;
  OfflineAudioContext?: new (numberOfChannels: number, length: number, sampleRate: number) => OfflineAudioContext;
  AudioManager?: {
    setSystemOptions?: (opts: {
      ios?: {
        category?: string;
        mode?: string;
        options?: string[];
        allowHaptics?: boolean;
        notifyOthersOnDeactivation?: boolean;
      };
    }) => void;
    setAudioSessionActivity?: (enabled: boolean) => Promise<void>;
    observeAudioInterruptions?: (param: boolean | string | null) => void;
    addSystemEventListener?: (
      name: 'interruption' | 'routeChange',
      cb: (event: Record<string, unknown>) => void
    ) => NativeAudioEventSubscription | null;
  };
}

let nativeAudioCache: NativeAudioModuleLike | null | undefined;
let nativeSessionConfigured = false;
let nativeInterruptionsInstalled = false;
const loadNativeAudioModule = (): NativeAudioModuleLike | null => {
  if (Platform.OS === 'web') return null;
  if (nativeAudioCache !== undefined) return nativeAudioCache;
  try { nativeAudioCache = require('react-native-audio-api') as NativeAudioModuleLike; } catch { nativeAudioCache = null; }
  return nativeAudioCache;
};

const IOS_AMBIENT_SESSION_OPTS = {
  ios: {
    category: 'ambient',
    mode: 'default',
    options: ['mixWithOthers'],
    allowHaptics: false,
    notifyOthersOnDeactivation: true,
  },
};

/**
 * Eagerly configure `AVAudioSession` on native iOS before the first `new AudioContext()`
 * executes via JSI so `AVAudioEngine` boots under `ambient` + `mixWithOthers` (respecting
 * the physical Silent switch and never interrupting podcasts/music).
 */
export const primeNativeAudioSession = (): void => {
  if (Platform.OS === 'web' || nativeSessionConfigured) return;
  const mgr = loadNativeAudioModule()?.AudioManager;
  if (!mgr || typeof mgr.setSystemOptions !== 'function') return;
  try {
    nativeSessionConfigured = true;
    mgr.setSystemOptions(IOS_AMBIENT_SESSION_OPTS);
  } catch { /* ignore */ }
};

/**
 * Observe native iOS/Android audio interruptions (phone calls, Siri, alarms) and route
 * changes (AirPods disconnect) so game audio suspends and recovers cleanly.
 */
export const installNativeAudioSystemHandlers = (handlers: {
  onInterruptionBegan: () => void;
  onInterruptionEnded: (shouldResume: boolean) => void;
  onRouteChange: () => void;
}): void => {
  if (Platform.OS === 'web' || nativeInterruptionsInstalled) return;
  const mgr = loadNativeAudioModule()?.AudioManager;
  if (!mgr) return;
  nativeInterruptionsInstalled = true;
  try {
    if (typeof mgr.observeAudioInterruptions === 'function') mgr.observeAudioInterruptions(true);
    if (typeof mgr.addSystemEventListener === 'function') {
      mgr.addSystemEventListener('interruption', (ev) => {
        const kind = typeof ev?.type === 'string' ? ev.type : '';
        if (kind === 'began') handlers.onInterruptionBegan();
        else if (kind === 'ended') handlers.onInterruptionEnded(ev?.shouldResume !== false);
      });
      mgr.addSystemEventListener('routeChange', () => { handlers.onRouteChange(); });
    }
  } catch { /* ignore */ }
};

const configureNativeSession = (active: boolean) => {
  const mgr = loadNativeAudioModule()?.AudioManager;
  if (!mgr) return;
  try {
    if (active && !nativeSessionConfigured && typeof mgr.setSystemOptions === 'function') {
      nativeSessionConfigured = true;
      mgr.setSystemOptions(IOS_AMBIENT_SESSION_OPTS);
    }
    if (typeof mgr.setAudioSessionActivity === 'function') void Promise.resolve(mgr.setAudioSessionActivity(active)).catch(() => undefined);
  } catch { /* ignore */ }
};

type AudioCtxCtor = new (options?: { latencyHint?: 'balanced' | 'interactive' | 'playback' }) => AudioContext;
type OfflineAudioCtxCtor = new (numberOfChannels: number, length: number, sampleRate: number) => OfflineAudioContext;
const getAudioContextCtor = (): AudioCtxCtor | null => {
  if (Platform.OS !== 'web') {
    const NativeCtor = loadNativeAudioModule()?.AudioContext;
    if (typeof NativeCtor === 'function') return NativeCtor;
  }
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtxCtor; webkitAudioContext?: AudioCtxCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
};
const getOfflineAudioContextCtor = (): OfflineAudioCtxCtor | null => {
  if (Platform.OS !== 'web') {
    const NativeOffline = loadNativeAudioModule()?.OfflineAudioContext;
    if (typeof NativeOffline === 'function') return NativeOffline;
  }
  const g = typeof globalThis !== 'undefined' ? (globalThis as unknown as { OfflineAudioContext?: OfflineAudioCtxCtor; webkitOfflineAudioContext?: OfflineAudioCtxCtor }) : null;
  const w = typeof window !== 'undefined' ? (window as unknown as { OfflineAudioContext?: OfflineAudioCtxCtor; webkitOfflineAudioContext?: OfflineAudioCtxCtor }) : null;
  return w?.OfflineAudioContext ?? w?.webkitOfflineAudioContext ?? g?.OfflineAudioContext ?? g?.webkitOfflineAudioContext ?? null;
};

export const NOTE_INDEX: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

export const noteToFreq = (note: string, transpose = 0): number => {
  const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(note);
  return m ? 440 * Math.pow(2, ((parseInt(m[2], 10) + 1) * 12 + NOTE_INDEX[m[1]] + transpose - 69) / 12) : 0;
};

export const resolveSpace = (bus: Bus | undefined, explicit: Space | undefined, patch: Space | undefined, tier?: SfxTier): Space => {
  if (bus === 'sfx') {
    if (tier === 'C') return explicit === 'hall' ? 'sfxRoom' : 'dry';
    if (explicit !== undefined) return explicit === 'echo' || explicit === 'room' ? 'sfxRoom' : explicit;
    return patch === 'hall' || patch === 'echo' || patch === 'room' || patch === 'sfxRoom' ? 'sfxRoom' : 'dry';
  }
  const chosen = explicit ?? patch ?? 'dry';
  return chosen === 'sfxRoom' ? 'room' : chosen;
};

const makeGain = (ctx: Ctx, value = 1): GainNode => { const g = ctx.createGain(); g.gain.value = value; return g; };
const setBiquad = (f: BiquadFilterNode | null, hz: number, q?: number, gainDb?: number) => {
  if (!f) return;
  f.frequency.value = hz;
  if (q !== undefined) f.Q.value = q;
  if (gainDb !== undefined && f.gain) f.gain.value = gainDb;
};
const makeBiquad = (ctx: Ctx, type: BiquadFilterType, freq: number, q?: number, gainDb?: number): BiquadFilterNode => {
  const f = ctx.createBiquadFilter();
  f.type = type;
  setBiquad(f, freq, q, gainDb);
  return f;
};

const wireSpaceSends = (ctx: Ctx, dryBus: GainNode, hallDest: GainNode, echoDest: GainNode, cfg: AudioConfig) => {
  const inputs: Partial<Record<Space, GainNode>> = {};
  const revSends: Partial<Record<Space, GainNode>> = {};
  const echoSends: Partial<Record<Space, GainNode>> = {};
  for (const space of MUSIC_SPACES) {
    if (space === 'dry') { inputs[space] = dryBus; continue; }
    const g = ctx.createGain();
    g.connect(dryBus);
    const [rev, ech] = cfg.space.musicSends[space === 'sfxRoom' ? 'room' : space] ?? MUSIC_SENDS[space];
    const rs = makeGain(ctx, rev); g.connect(rs).connect(hallDest); revSends[space] = rs;
    const es = makeGain(ctx, ech); g.connect(es).connect(echoDest); echoSends[space] = es;
    inputs[space] = g;
  }
  inputs.sfxRoom = inputs.room;
  return { inputs, revSends, echoSends };
};

interface ChipGraph {
  pulseWaves: Map<Duty, PeriodicWave>; waveVoice: PeriodicWave | null; noiseLong: AudioBuffer | null; noiseShort: AudioBuffer | null;
  musicInputs: Partial<Record<Space, GainNode>>; musicSidechainInputs: Partial<Record<Space, GainNode>>;
  sidechainRevBus: GainNode | null; sidechainEchoBus: GainNode | null;
  musicRevSends: Partial<Record<Space, GainNode>>; musicEchoSends: Partial<Record<Space, GainNode>>;
  sidechainRevSends: Partial<Record<Space, GainNode>>; sidechainEchoSends: Partial<Record<Space, GainNode>>;
  sfxInputs: Record<SfxTier, Partial<Record<Space, GainNode>>>;
  sfxRoomSends: Partial<Record<SfxTier, GainNode>>; sfxHallSends: Partial<Record<SfxTier, GainNode>>;
  musicFilter: BiquadFilterNode | null; musicPocket: BiquadFilterNode | null;
  musicHallIn: GainNode | null; musicHallFilter: BiquadFilterNode | null; musicHallLevel: GainNode | null; musicHallDuck: GainNode | null;
  echoes: DelayNode[]; musicEchoIn: GainNode | null; musicEchoFeedback: GainNode | null; musicEchoTone: BiquadFilterNode | null;
  masterHpf: BiquadFilterNode | null; masterPresence: BiquadFilterNode | null; masterLpf: BiquadFilterNode | null;
  masterLimiter: DynamicsCompressorNode | null; masterShaper: WaveShaperNode | null;
  hallReverb: ConvolverNode | null; hallOut: GainNode | null; sfxRoomReverb: ConvolverNode | null; sfxRoomOut: GainNode | null;
  sfxRoomInBus: GainNode | null; sfxHallInBus: GainNode | null;
  postMaster: AudioNode | null;
  monitorHp: BiquadFilterNode | null; monitorLp: BiquadFilterNode | null; monitorGain: GainNode | null;
  speakerOut: GainNode | null;
  monitorFiltersWired: boolean; monitorBypassConnected: boolean;
  musicDspActive: boolean; hallOutputConnected: boolean; hallSfxActiveUntil: number;
  analyser: AnalyserNode | null; analyserBuf: Float32Array<ArrayBuffer> | null;
  warmStage: number; warmGen: number; liveWarmDispatched: boolean; currentMusicLevel: number; lastSoftClipDrive: number; lastNativeLimiterSig: string;
  masterFallbackMode: 'compressor' | 'shaper' | 'plain'; sidechainPrimed: boolean;
  musicDuck: DuckState; sfxDuck: DuckState;
  panRails: Map<AudioNode, Map<number, StereoPannerNode>>;
  lpRails: Map<AudioNode, Map<number, BiquadFilterNode>>;
  tierStats: Record<SfxTier, { count: number; lastAt: number }>;
}

const freshGraph = (warmGen = 0): ChipGraph => ({
  pulseWaves: new Map(), waveVoice: null, noiseLong: null, noiseShort: null,
  musicInputs: {}, musicSidechainInputs: {}, sidechainRevBus: null, sidechainEchoBus: null,
  musicRevSends: {}, musicEchoSends: {}, sidechainRevSends: {}, sidechainEchoSends: {},
  sfxInputs: { S: {}, A: {}, B: {}, C: {} }, sfxRoomSends: {}, sfxHallSends: {},
  musicFilter: null, musicPocket: null, musicHallIn: null, musicHallFilter: null, musicHallLevel: null, musicHallDuck: null,
  echoes: [], musicEchoIn: null, musicEchoFeedback: null, musicEchoTone: null,
  masterHpf: null, masterPresence: null, masterLpf: null, masterLimiter: null, masterShaper: null,
  hallReverb: null, hallOut: null, sfxRoomReverb: null, sfxRoomOut: null, sfxRoomInBus: null, sfxHallInBus: null,
  postMaster: null, monitorHp: null, monitorLp: null, monitorGain: null, speakerOut: null,
  monitorFiltersWired: false, monitorBypassConnected: false,
  musicDspActive: true, hallOutputConnected: true, hallSfxActiveUntil: -Infinity,
  analyser: null, analyserBuf: null,
  warmStage: 3, warmGen, liveWarmDispatched: false, currentMusicLevel: 1, lastSoftClipDrive: MASTER_BUS.softClipDrive, lastNativeLimiterSig: '',
  masterFallbackMode: 'compressor', sidechainPrimed: false,
  musicDuck: { at: -Infinity, end: -Infinity, depth: 0 }, sfxDuck: { at: -Infinity, end: -Infinity, depth: 0 },
  panRails: new Map(), lpRails: new Map(),
  tierStats: { S: { count: 0, lastAt: -Infinity }, A: { count: 0, lastAt: -Infinity }, B: { count: 0, lastAt: -Infinity }, C: { count: 0, lastAt: -Infinity } },
});

const shouldSkipDuck = (st: DuckState, at: number, depth: number, tailMargin: number): boolean =>
  (at >= st.at - 0.01 && at <= st.end - tailMargin && depth < st.depth * 0.9) || (at < st.at - 0.005 && depth <= st.depth);

export class Chip {
  ctx: Ctx | null = null;
  private live: AudioContext | null = null;
  master: GainNode | null = null;
  musicBus: GainNode | null = null;
  sfxBus: GainNode | null = null;
  ambienceBus: GainNode | null = null;
  sfxTiers: Partial<Record<SfxTier, GainNode>> = {};
  sfxDuckGain: GainNode | null = null;
  private ambienceDuckGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private sidechainBus: GainNode | null = null;
  private voices: TrackedVoice[] = [];
  private dyingVoices: DyingVoice[] = [];
  private dyingTimer: ReturnType<typeof setTimeout> | null = null;
  private warmTimer: ReturnType<typeof setTimeout> | null = null;
  private warmIdleHandle: number | null = null;
  private idleSuspendTimer: ReturnType<typeof setTimeout> | null = null;
  private idleSuspended = false;
  private resumeInFlight = false;
  private resumeStartedAt = 0;
  private lastVoiceEndTime = 0;
  private canIdleSuspendFn: (() => boolean) | null = null;
  private onIdleSuspendFn: (() => void) | null = null;
  private onIdleResumeFn: (() => void) | null = null;
  private lastEchoSeconds = 0.28;
  private _monitorMode: MonitorMode = 'flat';
  private speakerOutputMuteOverride: boolean | null = null;
  private sdkAudioMuted = false;
  private adAudioMuted = false;
  private gestureUnlocked = false;
  private autoplayBlocked = false;
  private lastAwaitingGesture = false;
  private lastLiveState: string | null = null;
  private autoplayListeners = new Set<() => void>();
  private stateChangeWatched = new WeakSet<AudioContext>();
  private g: ChipGraph = freshGraph();
  voiceCount = 0;
  stolenVoices = 0;
  masterHealCount = 0;
  private lastHealthCheckMs = 0;
  reverbConfig = { hallSeconds: REVERB_SECONDS.hall, sfxRoomSeconds: REVERB_SECONDS.sfxRoom, sfxEchoEnabled: false };

  get liveContext(): AudioContext | null { return this.live; }
  get isOffline(): boolean { return Boolean(this.ctx && typeof (this.ctx as { startRendering?: unknown }).startRendering === 'function'); }
  get available(): boolean { return getAudioContextCtor() !== null; }
  get monitorMode(): MonitorMode { return this._monitorMode; }
  get isSdkAudioMuted(): boolean { return this.sdkAudioMuted; }
  get isAdAudioMuted(): boolean { return this.adAudioMuted; }
  get isSpeakerOutputMuted(): boolean {
    if (this.sdkAudioMuted || this.adAudioMuted) return true;
    if (this.speakerOutputMuteOverride !== null) return this.speakerOutputMuteOverride;
    return shouldMuteLiveSpeakerOutput();
  }
  get masterLimiterMode(): 'compressor' | 'shaper' | 'plain' { return this.g.masterFallbackMode; }
  get isIdleSuspended(): boolean { return this.idleSuspended; }
  get isMusicDspActive(): boolean { return this.g.musicDspActive; }
  get now(): number { return this.ctx?.currentTime ?? 0; }
  createOfflineContext(channels: number, length: number, sampleRate: number): OfflineAudioContext | null {
    const Ctor = getOfflineAudioContextCtor();
    if (!Ctor) return null;
    try { return new Ctor(channels, Math.max(1, Math.ceil(length)), sampleRate); } catch { return null; }
  }
  get activeVoices(): number {
    const now = this.now;
    let count = 0;
    for (const v of this.voices) if (v.end > now) count += 1;
    return count;
  }

  /** Register idle auto-suspend predicate & session hooks (wired once by src/audio/index.ts). */
  configureIdleSuspend(canSuspend: () => boolean, onSuspend?: () => void, onResume?: () => void): void {
    this.canIdleSuspendFn = canSuspend;
    this.onIdleSuspendFn = onSuspend ?? null;
    this.onIdleResumeFn = onResume ?? null;
  }

  /** Mark an already-suspended live context as idle-suspended so the next SFX wakes it seamlessly. */
  markIdleSuspended(): void {
    if (this.live && this.live.state === 'suspended') this.idleSuspended = true;
  }

  /** Cancel any pending idle auto-suspend countdown. */
  cancelIdleSuspend(): void {
    if (this.idleSuspendTimer !== null) {
      clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }

  /**
   * Schedule live hardware AudioContext suspension after `delayMs` of silence once
   * scheduled voices (+ room reverb tail) finish and no music/ambience is active.
   */
  scheduleIdleSuspend(delayMs: number = IDLE_AUDIO_SUSPEND_MS): void {
    if (!this.live || this.ctx !== this.live) return;
    const state = this.live.state as string | undefined;
    if (state === 'suspended' || state === 'closed') { this.cancelIdleSuspend(); return; }
    if (this.canIdleSuspendFn && !this.canIdleSuspendFn()) { this.cancelIdleSuspend(); return; }
    this.cancelIdleSuspend();
    const waitMs = Math.max(delayMs, Math.ceil(Math.max(0, (this.lastVoiceEndTime - this.now) * 1000)) + 350);
    this.idleSuspendTimer = setTimeout(() => {
      this.idleSuspendTimer = null;
      if (!this.live || this.ctx !== this.live) return;
      const curState = this.live.state as string | undefined;
      if (curState === 'suspended' || curState === 'closed') return;
      if (this.canIdleSuspendFn && !this.canIdleSuspendFn()) return;
      const curNow = this.now;
      if (this.lastVoiceEndTime > curNow + 0.02) { this.scheduleIdleSuspend(delayMs); return; }
      if (!this.g.musicDspActive && this.g.hallOutputConnected && curNow >= this.g.hallSfxActiveUntil) {
        this.disconnectHallOutput();
      }
      this.suspend({ idle: true });
      this.onIdleSuspendFn?.();
    }, waitMs);
    (this.idleSuspendTimer as unknown as { unref?: () => void })?.unref?.();
  }

  private effectiveHallSeconds(ctx: Ctx, configuredSeconds: number): number {
    return ctx === this.live && isMobileDevice()
      ? Math.min(configuredSeconds, MOBILE_LIVE_HALL_SECONDS)
      : configuredSeconds;
  }

  private safeDisconnect(node: AudioNode | null, dest?: AudioNode | null): void {
    if (!node || typeof node.disconnect !== 'function') return;
    try {
      if (dest) node.disconnect(dest);
      else node.disconnect();
    } catch {
      if (dest) { try { node.disconnect(); } catch { /* ignore */ } }
    }
  }

  private connectHallOutput(): void {
    const g = this.g;
    if (g.hallOutputConnected || !g.hallReverb || !g.hallOut) return;
    try { g.hallReverb.connect(g.hallOut); g.hallOutputConnected = true; } catch { /* ignore */ }
  }

  private disconnectHallOutput(): void {
    const g = this.g;
    if (!g.hallOutputConnected || !g.hallReverb) return;
    this.safeDisconnect(g.hallReverb, g.hallOut);
    g.hallOutputConnected = false;
  }

  /**
   * Connect or bypass music-only DSP (hall reverb & tempo echo feedback loop) on the
   * live hardware context so Music-OFF / halted modes skip continuous convolver + delay CPU.
   */
  setMusicDspActive(active: boolean): void {
    if (!this.ctx || this.ctx !== this.live) return;
    const g = this.g;
    if (g.musicDspActive === active) {
      if (active && g.hallReverb && !g.hallOutputConnected) this.connectHallOutput();
      return;
    }
    g.musicDspActive = active;
    const echo = g.echoes[0] ?? null;
    if (active) {
      if (echo && g.musicEchoTone && g.musicEchoFeedback && this.musicBus) {
        try {
          echo.connect(g.musicEchoTone);
          g.musicEchoTone.connect(g.musicEchoFeedback);
          g.musicEchoFeedback.connect(echo);
          g.musicEchoTone.connect(this.musicBus);
        } catch { /* ignore */ }
      }
      if (g.musicHallDuck && g.hallReverb) {
        try { g.musicHallDuck.connect(g.hallReverb); } catch { /* ignore */ }
      }
      this.connectHallOutput();
    } else {
      if (echo) this.safeDisconnect(echo);
      if (g.musicEchoTone) this.safeDisconnect(g.musicEchoTone);
      if (g.musicEchoFeedback) this.safeDisconnect(g.musicEchoFeedback);
      if (g.musicHallDuck) this.safeDisconnect(g.musicHallDuck);
      if (this.now >= g.hallSfxActiveUntil) this.disconnectHallOutput();
    }
  }

  setMonitorMode(mode: MonitorMode): void { this._monitorMode = mode; this.applyMonitorMode(); }

  private syncSpeakerOutput(): void {
    const ctx = this.ctx;
    const g = this.g;
    if (!ctx || ctx !== this.live || !g.monitorGain) return;
    const muted = this.isSpeakerOutputMuted;
    if (g.speakerOut) {
      g.speakerOut.gain.value = muted ? 0 : 1;
      return;
    }
    if (!muted) return;
    if (typeof g.monitorGain.disconnect === 'function') {
      try {
        g.monitorGain.disconnect(ctx.destination);
      } catch {
        try { g.monitorGain.disconnect(); } catch { /* ignore */ }
        if (g.analyser) { try { g.monitorGain.connect(g.analyser); } catch { /* ignore */ } }
      }
    }
    const speakerOut = makeGain(ctx, 0);
    g.monitorGain.connect(speakerOut).connect(ctx.destination);
    g.speakerOut = speakerOut;
  }

  setSpeakerOutputMuted(muted: boolean | null): void {
    this.speakerOutputMuteOverride = muted;
    this.syncSpeakerOutput();
  }

  /** Top-priority platform mute (e.g. CrazyGames `SDK.game.settings.muteAudio`), overriding user toggles and headless overrides. */
  setSdkAudioMuted(muted: boolean): void {
    this.sdkAudioMuted = Boolean(muted);
    this.syncSpeakerOutput();
  }

  /** Video-ad mute layer (active between `adStarted` and `adFinished`/`adError`), preserving platform `sdkAudioMuted` priority. */
  setAdAudioMuted(muted: boolean): void {
    this.adAudioMuted = Boolean(muted);
    this.syncSpeakerOutput();
  }

  private applyMonitorMode(): void {
    const g = this.g;
    if (!this.ctx || !g.postMaster || !g.monitorGain) return;
    const mg = g.monitorGain;
    if (this._monitorMode === 'phone') {
      if (!g.monitorHp) g.monitorHp = this.ctx.createBiquadFilter();
      if (!g.monitorLp) g.monitorLp = this.ctx.createBiquadFilter();
      g.monitorHp.type = 'highpass'; setBiquad(g.monitorHp, 300, 0.707);
      g.monitorLp.type = 'lowpass'; setBiquad(g.monitorLp, 5000, 0.707);
      if (!g.monitorFiltersWired) {
        if (g.monitorBypassConnected) { this.safeDisconnect(g.postMaster, mg); g.monitorBypassConnected = false; }
        this.safeDisconnect(g.monitorHp); this.safeDisconnect(g.monitorLp);
        g.postMaster.connect(g.monitorHp).connect(g.monitorLp).connect(mg);
        g.monitorFiltersWired = true;
      }
      mg.gain.value = 1;
      try { mg.channelCount = 1; mg.channelCountMode = 'explicit'; mg.channelInterpretation = 'speakers'; } catch { /* ignore */ }
      return;
    }
    // Bypass monitor BiquadFilters completely in 'flat' & 'lowVol' modes (zero idle filter DSP)
    if (g.monitorFiltersWired) {
      this.safeDisconnect(g.postMaster, g.monitorHp);
      this.safeDisconnect(g.monitorHp); this.safeDisconnect(g.monitorLp);
      g.monitorFiltersWired = false;
    }
    if (!g.monitorBypassConnected) { g.postMaster.connect(mg); g.monitorBypassConnected = true; }
    mg.gain.value = this._monitorMode === 'lowVol' ? Math.pow(10, -12 / 20) : 1;
    try { mg.channelCount = 2; mg.channelCountMode = 'max'; } catch { /* ignore */ }
  }

  private ensureAnalyser(): void {
    if (this.g.analyser || !this.ctx || !this.g.monitorGain || typeof this.ctx.createAnalyser !== 'function') return;
    try {
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      this.g.monitorGain.connect(an);
      this.g.analyser = an;
      this.g.analyserBuf = new Float32Array(an.fftSize);
    } catch { this.g.analyser = null; this.g.analyserBuf = null; }
  }

  getDiagnostics(): ChipDiagnostics {
    this.ensureAnalyser();
    const now = this.now;
    let rms = 0, peak = 0;
    const { analyser, analyserBuf, tierStats } = this.g;
    if (analyser && analyserBuf && typeof analyser.getFloatTimeDomainData === 'function') {
      try {
        analyser.getFloatTimeDomainData(analyserBuf);
        let sum = 0;
        for (let i = 0; i < analyserBuf.length; i++) { const v = Math.abs(analyserBuf[i]); if (v > peak) peak = v; sum += v * v; }
        rms = Math.sqrt(sum / analyserBuf.length);
      } catch { /* ignore */ }
    }
    const ti = (t: SfxTier) => ({ count: tierStats[t].count, recent: now - tierStats[t].lastAt < 0.75 });
    return {
      activeVoices: this.activeVoices, maxVoices: getActiveAudioConfig().buses.maxVoices,
      stolenVoices: this.stolenVoices, voiceCount: this.voiceCount, masterHealCount: this.masterHealCount,
      monitorMode: this._monitorMode, rms, peak,
      tiers: { S: ti('S'), A: ti('A'), B: ti('B'), C: ti('C') },
      ...(samplerStatsHook ? { sampler: samplerStatsHook() } : {}),
    };
  }

  private wireMasterStage(ctx: Ctx, cfg: AudioConfig, master: GainNode, monitorGain: GainNode): void {
    const g = this.g;
    g.masterHpf = makeBiquad(ctx, 'highpass', this.nyquistCap(cfg.master.hpfHz, 2000), cfg.master.hpfQ);
    g.masterPresence = makeBiquad(ctx, 'peaking', this.nyquistCap(cfg.master.presenceHz, 12000), cfg.master.presenceQ, cfg.master.presenceGainDb);
    g.masterLpf = makeBiquad(ctx, 'lowpass', this.nyquistCap(cfg.master.lpfHz, 18000));
    const postEq = master.connect(g.masterHpf).connect(g.masterPresence).connect(g.masterLpf);

    let postMaster: AudioNode = postEq;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      g.masterFallbackMode = 'compressor';
      const lim = (g.masterLimiter = ctx.createDynamicsCompressor());
      lim.threshold.value = cfg.master.limiterThreshold; lim.knee.value = cfg.master.limiterKnee;
      lim.ratio.value = cfg.master.limiterRatio; lim.attack.value = cfg.master.limiterAttack; lim.release.value = cfg.master.limiterRelease;
      const postLim = postEq.connect(lim);
      if (typeof ctx.createWaveShaper === 'function') {
        const shaper = (g.masterShaper = ctx.createWaveShaper());
        g.lastSoftClipDrive = cfg.master.softClipDrive;
        shaper.curve = cfg.master.softClipDrive === MASTER_BUS.softClipDrive ? getDefaultSoftClipCurve() : makeSoftClipCurve(MASTER_BUS.softClipSamples, cfg.master.softClipDrive);
        shaper.oversample = isMobileDevice() ? 'none' : '2x';
        postMaster = postLim.connect(shaper);
      } else {
        g.masterShaper = null;
        postMaster = postLim;
      }
    } else if (typeof ctx.createWaveShaper === 'function') {
      g.masterFallbackMode = 'shaper';
      g.masterLimiter = null;
      const shaper = (g.masterShaper = ctx.createWaveShaper());
      g.lastSoftClipDrive = cfg.master.softClipDrive;
      g.lastNativeLimiterSig = nativeLimiterSig(cfg.master);
      shaper.curve = makeNativeLimiterCurve(
        cfg.master.limiterThreshold,
        cfg.master.limiterKnee,
        cfg.master.limiterRatio,
        cfg.master.softClipDrive,
        MASTER_BUS.softClipSamples,
      );
      try { shaper.oversample = '2x'; } catch { shaper.oversample = 'none'; }
      postMaster = postEq.connect(shaper);
    } else {
      g.masterFallbackMode = 'plain';
      g.masterLimiter = null;
      g.masterShaper = null;
      master.gain.value = (0.78 / MASTER_BUS.gain) * cfg.master.gain * cfg.volumes.master;
    }

    g.postMaster = postMaster;
    g.monitorGain = monitorGain;
    g.monitorFiltersWired = false;
    g.monitorBypassConnected = false;
    this.applyMonitorMode();
  }

  /**
   * Hot-rebuild master EQ, limiter/shaper, music IIR filters, and ducking gains in place
   * on the existing AudioContext if a WebKit AudioParam or IIR filter ever latches NaN/Infinity.
   */
  rebuildMasterChain(): boolean {
    const ctx = this.ctx;
    const g = this.g;
    if (!ctx || !this.master || !g.monitorGain) return false;
    const cfg = getActiveAudioConfig();
    const now = this.now;

    // Tear down old master EQ / limiter / shaper & music IIR filter chains cleanly
    this.safeDisconnect(this.master);
    this.safeDisconnect(g.masterHpf);
    this.safeDisconnect(g.masterPresence);
    this.safeDisconnect(g.masterLpf);
    this.safeDisconnect(g.masterLimiter);
    this.safeDisconnect(g.masterShaper);
    this.safeDisconnect(g.postMaster);
    this.safeDisconnect(g.monitorHp);
    this.safeDisconnect(g.monitorLp);
    g.monitorHp = null;
    g.monitorLp = null;

    // Re-wire master stage into existing monitorGain (preserves destination + tapAudioStream + analyser)
    this.wireMasterStage(ctx, cfg, this.master, g.monitorGain);

    // Rebuild persistent music IIR filters so poisoned filter state cannot leak back into master
    if (this.musicBus && this.duckGain) {
      this.safeDisconnect(this.musicBus);
      this.safeDisconnect(g.musicFilter);
      this.safeDisconnect(g.musicPocket);
      g.musicFilter = makeBiquad(ctx, 'lowpass', this.nyquistCap(18000, 18000), 0.5);
      g.musicPocket = makeBiquad(ctx, 'peaking', this.nyquistCap(cfg.musicBalance.pocketHz, 12000), cfg.musicBalance.pocketQ, cfg.musicBalance.pocketGainDb);
      this.musicBus.connect(g.musicFilter).connect(g.musicPocket).connect(this.duckGain);
    }
    if (g.musicHallIn && g.musicHallLevel) {
      this.safeDisconnect(g.musicHallIn);
      this.safeDisconnect(g.musicHallFilter);
      g.musicHallFilter = makeBiquad(ctx, 'lowpass', this.nyquistCap(18000, 18000), 0.5);
      g.musicHallIn.connect(g.musicHallFilter).connect(g.musicHallLevel);
    }

    // Reset cached shared pan/LPF rails so any stale static filter state is discarded cleanly
    for (const rails of g.panRails.values()) for (const p of rails.values()) this.safeDisconnect(p);
    g.panRails.clear();
    for (const rails of g.lpRails.values()) for (const f of rails.values()) this.safeDisconnect(f);
    g.lpRails.clear();

    // Reset all ducking / sidechain gains to finite unity so a wedged AudioParam automation clears immediately
    for (const node of [this.duckGain, this.sfxDuckGain, this.ambienceDuckGain, g.musicHallDuck, this.sidechainBus, g.sidechainRevBus, g.sidechainEchoBus]) {
      if (!node) continue;
      try {
        node.gain.cancelScheduledValues(0);
        node.gain.setValueAtTime(1, now);
        node.gain.value = 1;
      } catch {
        try { node.gain.value = 1; } catch { /* ignore */ }
      }
    }
    g.musicDuck = { at: -Infinity, end: -Infinity, depth: 0 };
    g.sfxDuck = { at: -Infinity, end: -Infinity, depth: 0 };
    g.sidechainPrimed = false;

    this.applyAudioConfig(cfg);
    this.masterHealCount += 1;
    return true;
  }

  /**
   * Event-driven self-healing master bus watchdog (zero background timers).
   * Throttled to once per 1.5s while live audio is actively playing, or forced on demand.
   */
  checkMasterHealth(force = false): MasterHealthResult {
    const live = this.live;
    if (!this.ctx || !live || this.ctx !== live) return { healthy: true, healed: false };
    const nowMs = Date.now();
    if (!force && nowMs - this.lastHealthCheckMs < 1500) return { healthy: true, healed: false };
    this.lastHealthCheckMs = nowMs;

    const state = live.state as string;
    if ((state === 'interrupted' || (state === 'suspended' && !this.idleSuspended && this.gestureUnlocked)) && getIsAppActive()) {
      if (nowMs - this.resumeStartedAt > 1500) this.ensure(false, true);
      return { healthy: true, healed: false, reason: 'resumed-stalled-context' };
    }
    if (state !== 'running') return { healthy: true, healed: false };

    // 1. Check persistent bus & ducking AudioParams for NaN/Infinity
    const busNodes: (GainNode | null | undefined)[] = [
      this.master, this.musicBus, this.sfxBus, this.duckGain, this.sfxDuckGain,
      this.ambienceDuckGain, this.g.musicHallDuck, this.sidechainBus,
    ];
    for (const node of busNodes) {
      if (node && typeof node.gain?.value === 'number' && !Number.isFinite(node.gain.value)) {
        const healed = this.rebuildMasterChain();
        return { healthy: false, healed, reason: 'non-finite-bus-param' };
      }
    }

    // 2. Sample post-master output buffer via AnalyserNode to catch latched IIR NaN / blowup
    this.ensureAnalyser();
    const { analyser, analyserBuf } = this.g;
    if (analyser && analyserBuf && typeof analyser.getFloatTimeDomainData === 'function') {
      try {
        analyser.getFloatTimeDomainData(analyserBuf);
        for (let i = 0; i < analyserBuf.length; i++) {
          const s = analyserBuf[i];
          if (!Number.isFinite(s) || Math.abs(s) > 100) {
            const healed = this.rebuildMasterChain();
            return { healthy: false, healed, reason: 'non-finite-output' };
          }
        }
      } catch { /* ignore */ }
    }
    return { healthy: true, healed: false };
  }

  get isAwaitingUserGesture(): boolean {
    if (Platform.OS !== 'web' || (this.live && this.live.state === 'running')) return false;
    return this.autoplayBlocked || (Boolean(this.live) && this.live?.state !== 'running' && !this.gestureUnlocked);
  }

  subscribeAutoplayState(listener: () => void): () => void {
    this.autoplayListeners.add(listener);
    return () => { this.autoplayListeners.delete(listener); };
  }

  private notifyAutoplayState(force = false): void {
    const awaiting = this.isAwaitingUserGesture;
    if (!force && awaiting === this.lastAwaitingGesture) return;
    this.lastAwaitingGesture = awaiting;
    this.autoplayListeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  }

  markLiveRunning(ctx?: AudioContext | null, forceNotify = false): void {
    if (ctx && this.live && ctx !== this.live) return;
    const live = ctx ?? this.live;
    if (!live || live.state !== 'running') return;
    const wasRunning = this.lastLiveState === 'running';
    this.lastLiveState = 'running';
    this.idleSuspended = false;
    this.resumeInFlight = false;
    this.resumeStartedAt = 0;
    const changed = forceNotify || !wasRunning || !this.gestureUnlocked || this.autoplayBlocked || this.lastAwaitingGesture;
    this.gestureUnlocked = true;
    this.autoplayBlocked = false;
    if (this.ctx === live && this.g.warmStage < 3 && this.warmTimer === null && this.warmIdleHandle === null && getIsAppActive()) {
      this.scheduleWarmStep(live, this.g.warmGen);
    } else if (this.ctx === live && this.g.warmStage >= 3 && !this.g.liveWarmDispatched && getIsAppActive()) {
      this.g.liveWarmDispatched = true;
      liveWarmHooks.forEach((fn) => { try { fn(live); } catch { /* ignore */ } });
    }
    this.notifyAutoplayState(changed);
    this.scheduleIdleSuspend();
  }

  private watchLiveContextState(ctx: AudioContext): void {
    if (this.stateChangeWatched.has(ctx)) return;
    this.stateChangeWatched.add(ctx);
    const onStateChange = () => {
      if (this.live !== ctx) return;
      const prevState = this.lastLiveState;
      this.lastLiveState = ctx.state as string;
      if (ctx.state === 'running') this.markLiveRunning(ctx, prevState !== 'running');
      else if ((ctx.state === 'suspended' && !this.idleSuspended) || (ctx.state as string) === 'interrupted') {
        this.notifyAutoplayState(true);
      }
    };
    try {
      if (typeof ctx.addEventListener === 'function') {
        ctx.addEventListener('statechange', onStateChange);
      } else {
        // react-native-audio-api's BaseAudioContext exposes `onstatechange` instead of `addEventListener`.
        ctx.onstatechange = onStateChange;
      }
    } catch { /* ignore */ }
  }

  private getWebAutoplayPolicy(): 'allowed' | 'allowed-muted' | 'disallowed' | null {
    if (Platform.OS !== 'web' || typeof navigator === 'undefined') return null;
    const fn = (navigator as unknown as { getAutoplayPolicy?: (t: string) => 'allowed' | 'allowed-muted' | 'disallowed' }).getAutoplayPolicy;
    if (typeof fn !== 'function') return null;
    try { return fn.call(navigator, 'audiocontext'); } catch { return null; }
  }

  ensure(fromUserGesture = false, resumeIfSuspended = true): boolean {
    if (this.ctx && this.ctx !== this.live) return true;
    if (!getIsAppActive()) return false;
    if (this.ctx) {
      if (this.live && this.live.state === 'closed') {
        this.live = null; this.ctx = null; this.lastLiveState = null; this.g = freshGraph(this.g.warmGen);
      } else {
        if (this.live && this.live.state !== 'running') {
          const wasIdleSuspended = this.idleSuspended;
          this.lastLiveState = this.live.state as string;
          if (Platform.OS !== 'web') configureNativeSession(true);
          if (resumeIfSuspended && (fromUserGesture || wasIdleSuspended || Platform.OS !== 'web' || this.gestureUnlocked)) {
            if (wasIdleSuspended) this.onIdleResumeFn?.();
            if (!this.resumeInFlight || fromUserGesture || Date.now() - this.resumeStartedAt > 1500) {
              this.resumeInFlight = true;
              this.resumeStartedAt = Date.now();
              const resuming = this.live;
              void Promise.resolve(resuming.resume())
                .then(() => {
                  this.resumeInFlight = false;
                  this.resumeStartedAt = 0;
                  if (this.live === resuming && resuming.state === 'running') this.markLiveRunning(resuming, true);
                })
                .catch(() => { this.resumeInFlight = false; this.resumeStartedAt = 0; });
            }
          }
          // On Web, allow seamless zero-drop SFX scheduling while waking from intentional idle auto-suspend
          if (Platform.OS === 'web' && !fromUserGesture && !(wasIdleSuspended && resumeIfSuspended) && (this.live.state as string) !== 'running') {
            if (!this.gestureUnlocked) { this.autoplayBlocked = true; this.notifyAutoplayState(); }
            return false;
          }
        } else if (this.live && this.live.state === 'running') this.markLiveRunning(this.live);
        if (this.live && this.ctx === this.live && this.g.warmStage < 3 && this.warmTimer === null && this.warmIdleHandle === null) {
          this.scheduleWarmStep(this.live, this.g.warmGen);
        }
        return true;
      }
    }
    if (Platform.OS === 'web' && !fromUserGesture && !this.gestureUnlocked) {
      if (this.autoplayBlocked) return false;
      const policy = this.getWebAutoplayPolicy();
      if (policy === 'disallowed' || policy === 'allowed-muted') { this.autoplayBlocked = true; this.notifyAutoplayState(); return false; }
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) return false;
    try {
      if (Platform.OS !== 'web') configureNativeSession(true);
      let ctx: AudioContext;
      try { ctx = new Ctor({ latencyHint: 'balanced' }); } catch { ctx = new Ctor(); }
      this.live = ctx; this.lastLiveState = ctx.state as string;
      this.wire(ctx, true); this.watchLiveContextState(ctx);
      if (ctx.state === 'running') { this.markLiveRunning(ctx); return true; }
      if (Platform.OS === 'web' && !fromUserGesture && (ctx.state as string) !== 'running') {
        this.autoplayBlocked = true; this.notifyAutoplayState(); return false;
      }
      return true;
    } catch { this.ctx = null; return false; }
  }

  private cancelWarmup(): void {
    if (this.warmTimer !== null) { clearTimeout(this.warmTimer); this.warmTimer = null; }
    if (this.warmIdleHandle !== null) {
      const cancelIdle = typeof window !== 'undefined' ? (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback : undefined;
      if (typeof cancelIdle === 'function') cancelIdle(this.warmIdleHandle);
      this.warmIdleHandle = null;
    }
  }

  suspend(opts?: { idle?: boolean }): void {
    this.cancelWarmup();
    this.cancelIdleSuspend();
    this.resumeInFlight = false;
    this.resumeStartedAt = 0;
    this.idleSuspended = Boolean(opts?.idle);
    if (this.dyingTimer) { clearTimeout(this.dyingTimer); this.dyingTimer = null; }
    this.flushDyingVoices(Infinity);
    const state = this.live?.state as string | undefined;
    if (this.live && state !== 'suspended' && state !== 'closed' && typeof this.live.suspend === 'function') {
      this.lastLiveState = 'suspended';
      void Promise.resolve(this.live.suspend()).catch(() => undefined);
    }
    if (Platform.OS !== 'web' && this.live) configureNativeSession(false);
  }

  useContext(ctx: Ctx): () => void {
    this.cancelWarmup();
    const prev = {
      ctx: this.ctx, master: this.master, musicBus: this.musicBus, sfxBus: this.sfxBus,
      ambienceBus: this.ambienceBus, sfxTiers: this.sfxTiers, sfxDuckGain: this.sfxDuckGain,
      ambienceDuckGain: this.ambienceDuckGain, duckGain: this.duckGain, sidechainBus: this.sidechainBus,
      voices: this.voices, dyingVoices: this.dyingVoices, voiceCount: this.voiceCount,
      stolenVoices: this.stolenVoices, reverbConfig: { ...this.reverbConfig }, g: this.g,
    };
    this.wire(ctx, false);
    return () => {
      this.cancelWarmup();
      if (this.dyingTimer) { clearTimeout(this.dyingTimer); this.dyingTimer = null; }
      Object.assign(this, prev);
      if (this.ctx === this.live && this.dyingVoices.length > 0) this.armDyingFlush(this.nextDyingFlushDelayMs(this.now));
      if (this.ctx && this.ctx === this.live && this.g.warmStage < 3 && getIsAppActive()) this.scheduleWarmStep(this.ctx, this.g.warmGen);
    };
  }

  private wire(ctx: Ctx, deferHeavy = false) {
    const cfg = getActiveAudioConfig();
    const isLiveCtx = ctx === this.live;
    this.cancelWarmup();
    if (isLiveCtx) {
      this.cancelIdleSuspend();
      this.idleSuspended = false;
      this.resumeInFlight = false;
      this.resumeStartedAt = 0;
      this.lastVoiceEndTime = 0;
      if (this.dyingTimer) { clearTimeout(this.dyingTimer); this.dyingTimer = null; }
    }
    const g = (this.g = freshGraph(this.g.warmGen + 1));
    g.musicDspActive = !isLiveCtx || audioFlags.music;
    g.hallOutputConnected = false;
    this.ctx = ctx; this.voices = []; this.dyingVoices = []; this.voiceCount = 0; this.stolenVoices = 0;

    this.master = makeGain(ctx, cfg.master.gain * cfg.volumes.master);
    const monitorGain = ctx.createGain();
    if (isLiveCtx && this.isSpeakerOutputMuted) {
      const speakerOut = (g.speakerOut = makeGain(ctx, 0));
      monitorGain.connect(speakerOut).connect(ctx.destination);
    } else {
      monitorGain.connect(ctx.destination);
    }
    this.wireMasterStage(ctx, cfg, this.master, monitorGain);

    this.musicBus = makeGain(ctx, cfg.buses.musicBusGain * cfg.volumes.music);
    g.musicFilter = makeBiquad(ctx, 'lowpass', this.nyquistCap(18000, 18000), 0.5);
    g.musicPocket = makeBiquad(ctx, 'peaking', this.nyquistCap(cfg.musicBalance.pocketHz, 12000), cfg.musicBalance.pocketQ, cfg.musicBalance.pocketGainDb);
    this.duckGain = ctx.createGain();
    this.musicBus.connect(g.musicFilter).connect(g.musicPocket).connect(this.duckGain).connect(this.master);

    this.sfxBus = makeGain(ctx, cfg.buses.sfxBusGain * cfg.volumes.sfx);
    this.sfxBus.connect(this.master);
    this.sfxDuckGain = makeGain(ctx, 1);
    this.sfxDuckGain.connect(this.sfxBus);
    this.sfxTiers = {};
    for (const tier of SFX_TIERS) {
      const tg = makeGain(ctx, cfg.buses.sfxTierGains[tier]);
      tg.connect(tier === 'S' || tier === 'A' ? this.sfxBus : this.sfxDuckGain);
      this.sfxTiers[tier] = tg;
    }

    this.ambienceBus = makeGain(ctx, cfg.buses.ambienceBusGain * cfg.volumes.ambience);
    this.ambienceDuckGain = makeGain(ctx, 1);
    this.ambienceBus.connect(this.ambienceDuckGain).connect(this.master);

    const musicEchoIn = (g.musicEchoIn = ctx.createGain());
    const sfxRoomInBus = (g.sfxRoomInBus = ctx.createGain());
    const sfxHallInBus = (g.sfxHallInBus = ctx.createGain());
    const musicHallIn = (g.musicHallIn = ctx.createGain());
    g.musicHallFilter = makeBiquad(ctx, 'lowpass', this.nyquistCap(18000, 18000), 0.5);
    g.musicHallLevel = makeGain(ctx, cfg.buses.musicBusGain * cfg.volumes.music);
    g.musicHallDuck = makeGain(ctx, 1);
    musicHallIn.connect(g.musicHallFilter).connect(g.musicHallLevel).connect(g.musicHallDuck);

    const mMain = wireSpaceSends(ctx, this.musicBus, musicHallIn, musicEchoIn, cfg);
    g.musicInputs = mMain.inputs; g.musicRevSends = mMain.revSends; g.musicEchoSends = mMain.echoSends;

    this.sidechainBus = makeGain(ctx, 1); this.sidechainBus.connect(this.musicBus);
    g.sidechainRevBus = makeGain(ctx, 1); g.sidechainRevBus.connect(musicHallIn);
    g.sidechainEchoBus = makeGain(ctx, 1); g.sidechainEchoBus.connect(musicEchoIn);
    const mSc = wireSpaceSends(ctx, this.sidechainBus, g.sidechainRevBus, g.sidechainEchoBus, cfg);
    g.musicSidechainInputs = mSc.inputs; g.sidechainRevSends = mSc.revSends; g.sidechainEchoSends = mSc.echoSends;

    for (const tier of SFX_TIERS) {
      const tierOut = this.sfxTiers[tier]!;
      g.sfxInputs[tier].dry = tierOut;
      if (tier === 'C') { g.sfxInputs[tier] = { dry: tierOut, sfxRoom: tierOut, room: tierOut, echo: tierOut, hall: tierOut }; continue; }
      const roomIn = ctx.createGain(); roomIn.connect(tierOut);
      const roomSend = makeGain(ctx, cfg.space.sfxRoomSendScale * cfg.buses.sfxTierGains[tier]);
      roomIn.connect(roomSend).connect(sfxRoomInBus);
      g.sfxRoomSends[tier] = roomSend;
      g.sfxInputs[tier].sfxRoom = roomIn; g.sfxInputs[tier].room = roomIn; g.sfxInputs[tier].echo = roomIn;

      const hallIn = ctx.createGain(); hallIn.connect(tierOut);
      const hallSend = makeGain(ctx, cfg.space.sfxHallSendScale * cfg.buses.sfxBusGain * cfg.volumes.sfx * cfg.buses.sfxTierGains[tier]);
      hallIn.connect(hallSend).connect(sfxHallInBus);
      g.sfxHallSends[tier] = hallSend;
      g.sfxInputs[tier].hall = hallIn;
    }

    this.reverbConfig = { hallSeconds: cfg.space.hallSeconds, sfxRoomSeconds: cfg.space.sfxRoomSeconds, sfxEchoEnabled: false };
    if (deferHeavy) { g.warmStage = 0; this.scheduleWarmStep(ctx, g.warmGen); }
    else { this.attachEcho(ctx, cfg); this.attachSfxRoomReverb(ctx, cfg); this.attachHallReverb(ctx, cfg); this.buildWaves(ctx); g.warmStage = 3; }
  }

  private attachEcho(ctx: Ctx, cfg: AudioConfig) {
    const g = this.g;
    if (g.echoes.length > 0 || !g.musicEchoIn || !this.musicBus) return;
    const echo = ctx.createDelay(1.5);
    echo.delayTime.value = Math.max(0.05, Math.min(1.4, this.lastEchoSeconds));
    g.musicEchoFeedback = makeGain(ctx, cfg.space.musicEchoFeedback);
    g.musicEchoTone = makeBiquad(ctx, 'lowpass', cfg.space.musicEchoFilterHz);
    g.musicEchoIn.connect(echo);
    if (ctx !== this.live || g.musicDspActive) {
      echo.connect(g.musicEchoTone).connect(g.musicEchoFeedback).connect(echo);
      g.musicEchoTone.connect(this.musicBus);
    }
    g.echoes = [echo];
  }

  private attachSfxRoomReverb(ctx: Ctx, cfg: AudioConfig) {
    const g = this.g;
    if (g.sfxRoomReverb || !g.sfxRoomInBus || !this.sfxBus) return;
    const rev = (g.sfxRoomReverb = ctx.createConvolver());
    rev.buffer = this.impulse(ctx, cfg.space.sfxRoomSeconds, true);
    g.sfxRoomOut = makeGain(ctx, cfg.space.sfxRoomOutGain);
    g.sfxRoomInBus.connect(rev); rev.connect(g.sfxRoomOut).connect(this.sfxBus);
    this.reverbConfig.sfxRoomSeconds = cfg.space.sfxRoomSeconds;
  }

  private attachHallReverb(ctx: Ctx, cfg: AudioConfig) {
    const g = this.g;
    if (g.hallReverb || !this.master) return;
    const rev = (g.hallReverb = ctx.createConvolver());
    rev.buffer = this.impulse(ctx, this.effectiveHallSeconds(ctx, cfg.space.hallSeconds), false);
    g.hallOut = makeGain(ctx, cfg.space.hallOutGain);
    g.hallOut.connect(this.master);
    g.sfxHallInBus?.connect(rev);
    if (ctx !== this.live || g.musicDspActive) {
      g.musicHallDuck?.connect(rev);
      rev.connect(g.hallOut);
      g.hallOutputConnected = true;
    } else if (this.now < g.hallSfxActiveUntil) {
      rev.connect(g.hallOut);
      g.hallOutputConnected = true;
    }
    this.reverbConfig.hallSeconds = cfg.space.hallSeconds;
  }

  private scheduleWarmStep(ctx: Ctx, gen: number): void {
    if (this.g.warmStage >= 3 || this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
    const runStep = () => {
      this.warmTimer = null; this.warmIdleHandle = null;
      if (this.g.warmGen !== gen || this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
      const st = (ctx as AudioContext).state as string | undefined;
      if (st === 'closed' || st === 'suspended') return;
      const cfg = getActiveAudioConfig();
      try {
        if (this.g.warmStage === 0) { this.buildWaves(ctx); this.g.warmStage = 1; }
        else if (this.g.warmStage === 1) { this.attachEcho(ctx, cfg); this.attachSfxRoomReverb(ctx, cfg); this.g.warmStage = 2; }
        else if (this.g.warmStage === 2) {
          this.attachHallReverb(ctx, cfg);
          this.g.warmStage = 3;
          if (!this.g.liveWarmDispatched) {
            this.g.liveWarmDispatched = true;
            liveWarmHooks.forEach((fn) => { try { fn(ctx as AudioContext); } catch { /* ignore */ } });
          }
        }
      } catch { this.g.warmStage = 3; return; }
      if (this.g.warmStage < 3) this.scheduleWarmStep(ctx, gen);
    };
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      if (this.g.warmGen !== gen || this.ctx !== ctx || ctx !== this.live || !getIsAppActive()) return;
      const reqIdle = typeof window !== 'undefined' ? (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback : undefined;
      if (typeof reqIdle === 'function') this.warmIdleHandle = reqIdle(runStep, { timeout: 120 });
      else runStep();
    }, this.g.warmStage === 0 ? 24 : 32);
  }

  applyAudioConfig(cfg: AudioConfig = getActiveAudioConfig()): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const g = this.g;
    const masterScale = g.masterFallbackMode === 'plain' ? 0.78 / MASTER_BUS.gain : 1;
    if (this.master) this.master.gain.value = cfg.master.gain * cfg.volumes.master * masterScale;
    setBiquad(g.masterHpf, this.nyquistCap(cfg.master.hpfHz, 2000), cfg.master.hpfQ);
    setBiquad(g.masterPresence, this.nyquistCap(cfg.master.presenceHz, 12000), cfg.master.presenceQ, cfg.master.presenceGainDb);
    setBiquad(g.masterLpf, this.nyquistCap(cfg.master.lpfHz, 18000));
    if (g.masterLimiter) {
      g.masterLimiter.threshold.value = cfg.master.limiterThreshold; g.masterLimiter.knee.value = cfg.master.limiterKnee;
      g.masterLimiter.ratio.value = cfg.master.limiterRatio; g.masterLimiter.attack.value = cfg.master.limiterAttack; g.masterLimiter.release.value = cfg.master.limiterRelease;
    }
    if (g.masterShaper) {
      if (g.masterFallbackMode === 'shaper') {
        const sig = nativeLimiterSig(cfg.master);
        if (sig !== g.lastNativeLimiterSig) {
          g.lastNativeLimiterSig = sig;
          g.lastSoftClipDrive = cfg.master.softClipDrive;
          // react-native-audio-api forbids reassigning WaveShaperNode.curve after creation;
          // hot-rebuild the master chain cleanly on native so the new curve takes effect.
          if (Platform.OS !== 'web') {
            this.rebuildMasterChain();
            return;
          }
          try {
            g.masterShaper.curve = makeNativeLimiterCurve(
              cfg.master.limiterThreshold,
              cfg.master.limiterKnee,
              cfg.master.limiterRatio,
              cfg.master.softClipDrive,
              MASTER_BUS.softClipSamples,
            );
          } catch { /* ignore */ }
        }
      } else if (Math.abs(g.lastSoftClipDrive - cfg.master.softClipDrive) > 0.001) {
        g.lastSoftClipDrive = cfg.master.softClipDrive;
        if (Platform.OS !== 'web') {
          this.rebuildMasterChain();
          return;
        }
        try { g.masterShaper.curve = makeSoftClipCurve(MASTER_BUS.softClipSamples, cfg.master.softClipDrive); } catch { /* ignore */ }
      }
    }
    const targetMusicGain = cfg.buses.musicBusGain * cfg.volumes.music * g.currentMusicLevel;
    for (const node of [this.musicBus, g.musicHallLevel]) {
      if (!node) continue;
      try { node.gain.setTargetAtTime(targetMusicGain, this.now, 0.015); } catch { node.gain.value = targetMusicGain; }
    }
    setBiquad(g.musicPocket, cfg.musicBalance.pocketHz, cfg.musicBalance.pocketQ, cfg.musicBalance.pocketGainDb);
    if (this.sfxBus) this.sfxBus.gain.value = cfg.buses.sfxBusGain * cfg.volumes.sfx;
    for (const tier of SFX_TIERS) {
      const tg = cfg.buses.sfxTierGains[tier];
      if (this.sfxTiers[tier]) this.sfxTiers[tier]!.gain.value = tg;
      if (g.sfxRoomSends[tier]) g.sfxRoomSends[tier]!.gain.value = cfg.space.sfxRoomSendScale * tg;
      if (g.sfxHallSends[tier]) g.sfxHallSends[tier]!.gain.value = cfg.space.sfxHallSendScale * cfg.buses.sfxBusGain * cfg.volumes.sfx * tg;
    }
    if (this.ambienceBus) this.ambienceBus.gain.value = cfg.buses.ambienceBusGain * cfg.volumes.ambience;
    if (g.hallOut) g.hallOut.gain.value = cfg.space.hallOutGain;
    if (g.sfxRoomOut) g.sfxRoomOut.gain.value = cfg.space.sfxRoomOutGain;
    if (g.musicEchoFeedback) g.musicEchoFeedback.gain.value = cfg.space.musicEchoFeedback;
    setBiquad(g.musicEchoTone, cfg.space.musicEchoFilterHz);
    for (const space of MUSIC_SPACES) {
      if (space === 'dry') continue;
      const [rev, ech] = cfg.space.musicSends[space === 'sfxRoom' ? 'room' : space] ?? MUSIC_SENDS[space];
      if (g.musicRevSends[space]) g.musicRevSends[space]!.gain.value = rev;
      if (g.musicEchoSends[space]) g.musicEchoSends[space]!.gain.value = ech;
      if (g.sidechainRevSends[space]) g.sidechainRevSends[space]!.gain.value = rev;
      if (g.sidechainEchoSends[space]) g.sidechainEchoSends[space]!.gain.value = ech;
    }
    if (g.hallReverb && Math.abs(this.reverbConfig.hallSeconds - cfg.space.hallSeconds) > 0.01) {
      this.reverbConfig.hallSeconds = cfg.space.hallSeconds;
      try { g.hallReverb.buffer = this.impulse(ctx, this.effectiveHallSeconds(ctx, cfg.space.hallSeconds), false); } catch { /* ignore */ }
    }
    if (g.sfxRoomReverb && Math.abs(this.reverbConfig.sfxRoomSeconds - cfg.space.sfxRoomSeconds) > 0.01) {
      this.reverbConfig.sfxRoomSeconds = cfg.space.sfxRoomSeconds;
      try { g.sfxRoomReverb.buffer = this.impulse(ctx, cfg.space.sfxRoomSeconds, true); } catch { /* ignore */ }
    }
  }

  private impulse(ctx: Ctx, seconds: number, fastDamp = false): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const channels = Math.min(2, ctx.destination.channelCount || 1);
    const buf = ctx.createBuffer(channels, len, ctx.sampleRate);
    let seed = fastDamp ? 0x51a7c3d : 0x2f6e2b1;
    const fadeIn = fastDamp ? 140 : 400;
    for (let c = 0; c < channels; c++) {
      const data = buf.getChannelData(c);
      let smooth = 0;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const k = i / len, u = 1 - k, damp = fastDamp ? 0.45 + 0.5 * k : 0.25 + 0.7 * k;
        smooth = smooth * damp + (seed / 0x80000000 - 1) * (1 - damp);
        data[i] = smooth * (fastDamp ? u * u * u : u * u) * Math.sqrt(u) * (i < fadeIn ? i / fadeIn : 1);
      }
    }
    return buf;
  }

  private input(bus: Bus | undefined, space: Space | undefined, tier?: SfxTier, sidechain?: boolean): GainNode | null {
    if (bus === 'sfx') return this.g.sfxInputs[tier ?? 'B'][space ?? 'dry'] ?? this.sfxTiers[tier ?? 'B'] ?? this.sfxBus;
    const s = space === 'sfxRoom' ? 'room' : space ?? 'dry';
    return sidechain ? this.g.musicSidechainInputs[s] ?? this.sidechainBus ?? this.musicBus : this.g.musicInputs[s] ?? this.musicBus;
  }

  private nyquistCapFor(ctx: Ctx | null, hz: number, maxHz = 20000): number {
    const sr = ctx?.sampleRate;
    const nyq = sr && Number.isFinite(sr) && sr > 0 ? sr * 0.45 : maxHz;
    const safeHz = Number.isFinite(hz) ? hz : maxHz;
    return Math.max(20, Math.min(maxHz, nyq, safeHz));
  }

  private nyquistCap(hz: number, maxHz = 20000): number {
    return this.nyquistCapFor(this.ctx, hz, maxHz);
  }

  private safeAt(at: number): number {
    const finiteAt = Number.isFinite(at) ? Math.max(0, at) : this.now;
    return this.ctx && this.ctx === this.live ? Math.max(this.now + 0.002, finiteAt) : finiteAt;
  }

  private cancelSmooth(param: AudioParam, at: number): boolean {
    const withHold = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof withHold.cancelAndHoldAtTime === 'function') {
      try { withHold.cancelAndHoldAtTime(at); return true; } catch { /* fallback */ }
    }
    try { param.cancelScheduledValues(at); } catch { /* ignore */ }
    return false;
  }

  private disconnectNode(node: AudioNode | null): void {
    if (!node || !this.ctx || this.ctx !== this.live) return;
    try { if (typeof node.disconnect === 'function') node.disconnect(); } catch { /* ignore */ }
  }

  private releaseVoice(v: TrackedVoice, live: boolean) {
    if (live) this.disconnectNode(v.outNode);
    v.outNode = null; v.gain = null; v.sources.length = 0;
  }

  private fadeAndStopVoice(v: TrackedVoice, at: number, fadeSec: number, stopPad: number, immediateIfFuture: boolean): void {
    if (immediateIfFuture && v.at >= at) {
      if (v.gain) {
        try {
          const g = v.gain.gain;
          g.cancelScheduledValues(at);
          g.setValueAtTime(0.0001, at);
        } catch { /* ignore */ }
      }
      const abortAt = Math.max(this.now, at);
      for (const src of v.sources) { try { src.stop(abortAt); } catch { /* ignore */ } }
      return;
    }
    if (v.gain) {
      try {
        const g = v.gain.gain;
        if (!this.cancelSmooth(g, at)) g.setValueAtTime(Math.max(0.0001, Number.isFinite(g.value) && g.value > 0 ? g.value : 0.0001), at);
        g.linearRampToValueAtTime(0.0001, at + fadeSec);
      } catch { /* ignore */ }
    }
    for (const src of v.sources) { try { src.stop(at + fadeSec + stopPad); } catch { /* ignore */ } }
  }

  private flushDyingVoices(now: number): void {
    if (this.dyingVoices.length === 0) return;
    let write = 0;
    for (let i = 0; i < this.dyingVoices.length; i++) {
      const e = this.dyingVoices[i];
      if (e.disconnectAt <= now) { this.disconnectNode(e.outNode); e.outNode = null; }
      else this.dyingVoices[write++] = e;
    }
    this.dyingVoices.length = write;
  }

  private nextDyingFlushDelayMs(now: number): number {
    let earliest = Infinity;
    for (const e of this.dyingVoices) if (e.disconnectAt < earliest) earliest = e.disconnectAt;
    return Number.isFinite(earliest) ? Math.max(20, Math.ceil((earliest - now) * 1000) + 15) : 25;
  }

  private armDyingFlush(delayMs: number): void {
    if (!this.ctx || this.ctx !== this.live || this.dyingVoices.length === 0 || this.dyingTimer) return;
    this.dyingTimer = setTimeout(() => { this.dyingTimer = null; this.pruneFinishedVoices(); }, Math.max(20, Math.ceil(delayMs)));
  }

  pruneFinishedVoices(cutoff?: number): void {
    if (!this.ctx) return;
    const now = this.now, live = this.ctx === this.live, pruneBefore = cutoff ?? (live ? now - 0.03 : now);
    if (this.voices.length > 0) {
      let write = 0;
      for (let i = 0; i < this.voices.length; i++) {
        const v = this.voices[i];
        if (v.end <= pruneBefore) this.releaseVoice(v, live);
        else this.voices[write++] = v;
      }
      this.voices.length = write;
    }
    this.flushDyingVoices(now);
    if (live && !this.g.musicDspActive && this.g.hallOutputConnected && now >= this.g.hallSfxActiveUntil) {
      this.disconnectHallOutput();
    }
    if (live && this.dyingVoices.length > 0) this.armDyingFlush(this.nextDyingFlushDelayMs(now));
  }

  sidechainPump(rawAt: number, depth: number, release = 0.17) {
    if (!this.ctx || !this.sidechainBus || !Number.isFinite(depth)) return;
    const at = this.safeAt(rawAt);
    const clamped = Math.max(0, Math.min(0.86, depth * (getActiveAudioConfig().soundtrack?.sidechainDepth ?? 1)));
    if (clamped <= 0.01) return;
    const floor = Math.max(0.14, 1 - clamped);
    const preAt = this.ctx === this.live ? Math.max(this.now, at - 0.002) : Math.max(0, at - 0.002);
    const rampAt = Math.max(preAt + 0.002, at + 0.008);
    const relAt = rampAt + 0.006;
    const safeRel = Number.isFinite(release) ? release : 0.17;
    const tau = Math.max(0.025, safeRel / 3);
    for (const bus of [this.sidechainBus, this.g.sidechainRevBus, this.g.sidechainEchoBus]) {
      if (!bus) continue;
      const g = bus.gain;
      try {
        if (!this.cancelSmooth(g, preAt) || !this.g.sidechainPrimed) g.setValueAtTime(1, preAt);
        g.linearRampToValueAtTime(floor, rampAt);
        g.setTargetAtTime(1, relAt, tau);
      } catch { /* ignore */ }
    }
    this.g.sidechainPrimed = true;
  }

  private reserveVoice(at: number, end: number, priority: VoicePriority, soft?: boolean, sfxTier?: SfxTier, bus?: Bus): TrackedVoice | null {
    const maxVoices = getActiveAudioConfig().buses.maxVoices;
    const live = this.ctx === this.live;
    if (this.voices.length > 16 || this.dyingVoices.length > 0) this.pruneFinishedVoices(live ? this.now - 0.03 : at);

    // O(1) fast path: when total tracked voices are below maxVoices, peak concurrency cannot exceed maxVoices
    if (this.voices.length >= maxVoices) {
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
          if (v.at <= at) running += 1; else events.push({ t: v.at, delta: 1 });
          if (v.end < end) events.push({ t: v.end, delta: -1 });
        }
        events.sort((a, b) => (a.t !== b.t ? a.t - b.t : a.delta - b.delta));
        let peak = running;
        for (let i = 0; i < events.length; i++) { running += events[i].delta; if (running > peak) peak = running; }
        overlapping = peak;
      }

      const hardCap = maxVoices * 2;
      if (overlapping >= maxVoices || this.voices.length >= hardCap) {
        if (soft && priority === 0 && overlapping >= maxVoices) return null;
        const pickVictim = (requireActive: boolean, requireOverlap: boolean): number => {
          let bestIdx = -1, bestPadRank = 2;
          for (let i = 0; i < this.voices.length; i++) {
            const v = this.voices[i], isPad = v.bus !== 'sfx' && v.end - v.at > 0.85;
            const canSteal = v.priority < priority || (priority >= 1 && v.priority === priority && (priority >= 2 || v.bus === 'sfx' || !isPad));
            if (!canSteal) continue;
            if (requireActive && !(v.at <= at + 0.015 && v.end > at)) continue;
            if (requireOverlap && !(v.at < end && v.end > at)) continue;
            const padRank = isPad ? 1 : 0;
            if (bestIdx === -1 || padRank < bestPadRank || (padRank === bestPadRank && (v.priority < this.voices[bestIdx].priority || (v.priority === this.voices[bestIdx].priority && v.at < this.voices[bestIdx].at)))) {
              bestIdx = i; bestPadRank = padRank;
            }
          }
          return bestIdx;
        };
        let victimIdx = pickVictim(true, false);
        if (victimIdx === -1 && (priority >= 2 || this.voices.length >= hardCap)) victimIdx = pickVictim(false, true);
        if (victimIdx === -1 && this.voices.length >= hardCap) victimIdx = pickVictim(false, false);
        if (victimIdx !== -1) this.stealVoice(this.voices.splice(victimIdx, 1)[0], at);
        else {
          const emergencyCap = priority >= 3 ? maxVoices + 8 : priority === 2 ? maxVoices + 4 : maxVoices;
          if (priority < 2 || overlapping >= emergencyCap || this.voices.length >= hardCap) return null;
        }
      }
    }

    const entry: TrackedVoice = { at, end, priority, bus, gain: null, outNode: null, sources: [] };
    this.voices.push(entry);
    this.voiceCount += 1;
    if (sfxTier) { this.g.tierStats[sfxTier].count += 1; this.g.tierStats[sfxTier].lastAt = at; }
    if (live) {
      if (end > this.lastVoiceEndTime) this.lastVoiceEndTime = end;
      if (!this.canIdleSuspendFn || this.canIdleSuspendFn()) this.scheduleIdleSuspend();
    }
    return entry;
  }

  fadeOutMusicVoices(fadeSec = 0.035) {
    if (!this.ctx || this.voices.length === 0) return;
    const now = this.now, live = this.ctx === this.live, dur = Math.max(0.01, fadeSec);
    let write = 0, queuedDying = false;
    for (let i = 0; i < this.voices.length; i++) {
      const v = this.voices[i];
      if (v.bus === 'sfx') { if (v.end > now) this.voices[write++] = v; else this.releaseVoice(v, live); continue; }
      if (v.end <= now) { this.releaseVoice(v, live); continue; }
      this.fadeAndStopVoice(v, now, dur, 0.006, true);
      if (live && v.outNode) { this.dyingVoices.push({ disconnectAt: now + dur + 0.025, outNode: v.outNode }); queuedDying = true; }
      v.outNode = null; v.gain = null; v.sources.length = 0;
    }
    this.voices.length = write;
    if (queuedDying) this.armDyingFlush((dur + 0.04) * 1000);
  }

  private stealVoice(victim: TrackedVoice, at: number) {
    this.stolenVoices += 1;
    this.fadeAndStopVoice(victim, at, 0.008, 0.002, true);
    if (this.ctx === this.live && victim.outNode) {
      const disconnectAt = Math.max(this.now, at) + 0.028;
      this.dyingVoices.push({ disconnectAt, outNode: victim.outNode });
      this.armDyingFlush((disconnectAt - this.now) * 1000 + 15);
    }
    victim.outNode = null; victim.gain = null; victim.sources.length = 0;
  }

  setMusicFilter(hz: number, glide = 0.4) {
    if (!Number.isFinite(hz) || !this.ctx || !this.g.musicFilter) return;
    const safeGlide = Number.isFinite(glide) ? glide : 0.4;
    const targetHz = Math.max(200, this.nyquistCap(hz, 18000)), tau = Math.max(0.01, safeGlide / 3);
    try {
      this.g.musicFilter.frequency.setTargetAtTime(targetHz, this.now, tau);
      this.g.musicHallFilter?.frequency.setTargetAtTime(targetHz, this.now, tau);
    } catch { /* ignore */ }
  }

  setMusicLevel(level: number, glide = 0.4) {
    if (!Number.isFinite(level)) return;
    const safeGlide = Number.isFinite(glide) ? glide : 0.4;
    this.g.currentMusicLevel = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.musicBus) return;
    const cfg = getActiveAudioConfig();
    const target = cfg.buses.musicBusGain * cfg.volumes.music * this.g.currentMusicLevel, tau = Math.max(0.01, safeGlide / 3);
    try {
      this.musicBus.gain.setTargetAtTime(target, this.now, tau);
      this.g.musicHallLevel?.gain.setTargetAtTime(target, this.now, tau);
    } catch { /* ignore */ }
  }

  private applyDuckCurve(node: GainNode | null, at: number, floor: number, attackTau: number, holdSec: number, releaseTau: number) {
    if (!node || !Number.isFinite(at) || !Number.isFinite(floor)) return;
    const safeFloor = Math.max(0.05, Math.min(1, floor));
    const safeAttack = Math.max(0.005, Number.isFinite(attackTau) ? attackTau : 0.014);
    const safeHold = Math.max(0.01, Number.isFinite(holdSec) ? holdSec : 0.05);
    const safeRelease = Math.max(0.02, Number.isFinite(releaseTau) ? releaseTau : 0.1);
    const g = node.gain;
    try {
      if (!this.cancelSmooth(g, at) && typeof g.setValueAtTime === 'function') {
        g.setValueAtTime(Math.max(0.05, typeof g.value === 'number' && Number.isFinite(g.value) ? g.value : 1), at);
      }
      // Offset setTargetAtTime by +1 ms after cancelSmooth(at) so WebKit/Safari never hits same-timestamp
      // cancelAndHoldAtTime/setTargetAtTime timeline collisions that can evaluate to NaN or silence.
      const startAt = at + 0.001;
      g.setTargetAtTime(safeFloor, startAt, safeAttack);
      g.setTargetAtTime(1, startAt + safeHold, safeRelease);
    } catch { /* ignore */ }
  }

  duck(depth: number, rawAt: number, release = 0.5) {
    if (!this.ctx || !this.duckGain) return;
    const at = this.safeAt(rawAt), dcfg = getActiveAudioConfig().ducking;
    const scaled = Math.max(0, Math.min(0.95, depth * dcfg.musicDuckScale));
    if (scaled <= 0.001) return;
    const scaledRel = Math.max(0.05, release * dcfg.musicDuckReleaseScale), st = this.g.musicDuck;
    if (shouldSkipDuck(st, at, scaled, 0.04)) return;
    st.at = at; st.end = Math.max(st.end, at + 0.07 + scaledRel); st.depth = scaled;
    const floor = Math.max(0.05, 1 - scaled), tau = Math.max(0.025, scaledRel / 3);
    this.applyDuckCurve(this.duckGain, at, floor, 0.014, 0.07, tau);
    this.applyDuckCurve(this.g.musicHallDuck, at, floor, 0.014, 0.07, tau);
  }

  duckSfx(depth: number, rawAt: number, release = 0.35) {
    if (!this.ctx) return;
    const at = this.safeAt(rawAt), dcfg = getActiveAudioConfig().ducking;
    const clamped = Math.max(0, Math.min(0.85, depth * dcfg.sfxDuckScale));
    const scaledRel = Math.max(0.05, release * dcfg.sfxDuckReleaseScale), st = this.g.sfxDuck;
    if (shouldSkipDuck(st, at, clamped, 0.03)) return;
    st.at = at; st.end = Math.max(st.end, at + 0.05 + scaledRel); st.depth = clamped;
    if (clamped > 0.001) this.applyDuckCurve(this.sfxDuckGain, at, Math.max(0.15, 1 - clamped), 0.01, 0.05, Math.max(0.025, scaledRel / 3));
    const amb = Math.max(0, Math.min(0.85, depth * dcfg.ambienceDuckScale));
    if (amb > 0.001) this.applyDuckCurve(this.ambienceDuckGain, at, Math.max(0.25, 1 - amb * 1.15), 0.012, 0.08, Math.max(0.04, scaledRel / 2.5));
  }

  setEchoTime(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    const clamped = Math.max(0.05, Math.min(1.4, seconds));
    this.lastEchoSeconds = clamped;
    if (!this.ctx) return;
    for (const echo of this.g.echoes) { try { echo.delayTime.setTargetAtTime(clamped, this.now, 0.05); } catch { /* ignore */ } }
  }

  private getPulseWaveFrom(ctx: Ctx, cache: DryWaveCache, duty: Duty): PeriodicWave {
    const existing = cache.pulseWaves.get(duty);
    if (existing) return existing;
    const N = 48, real = new Float32Array(N), imag = new Float32Array(N);
    for (let n = 1; n < N; n++) {
      const s = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
      real[n] = s * Math.cos(n * Math.PI * duty);
      imag[n] = s * Math.sin(n * Math.PI * duty);
    }
    const wave = ctx.createPeriodicWave(real, imag);
    cache.pulseWaves.set(duty, wave);
    return wave;
  }

  private getWaveVoiceFrom(ctx: Ctx, cache: DryWaveCache): PeriodicWave {
    if (cache.waveVoice) return cache.waveVoice;
    const samples = [0, 2, 4, 6, 8, 10, 12, 14, 15, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 1, 1, 0, 0, 0, 0].map((v) => v / 7.5 - 1);
    const H = 16, re = new Float32Array(H), im = new Float32Array(H);
    for (let k = 1; k < H; k++) {
      let a = 0, b = 0;
      samples.forEach((x, i) => { const ph = (2 * Math.PI * k * i) / samples.length; a += x * Math.cos(ph); b += x * Math.sin(ph); });
      re[k] = a / samples.length; im[k] = b / samples.length;
    }
    return (cache.waveVoice = ctx.createPeriodicWave(re, im));
  }

  private getNoiseBufferFrom(ctx: Ctx, cache: DryWaveCache, short: boolean): AudioBuffer {
    if (short && cache.noiseShort) return cache.noiseShort;
    if (!short && cache.noiseLong) return cache.noiseLong;
    const len = ctx.sampleRate, buf = ctx.createBuffer(1, len, len), data = buf.getChannelData(0);
    let lfsr = 0x7fff, out = 1;
    for (let i = 0; i < len; i++) {
      if (i % 4 === 0) {
        const bit = (lfsr ^ (lfsr >> 1)) & 1;
        lfsr = (lfsr >> 1) | (bit << 14);
        if (short) lfsr = (lfsr & ~(1 << 6)) | (bit << 6);
        out = lfsr & 1 ? 1 : -1;
      }
      data[i] = out;
    }
    if (short) cache.noiseShort = buf; else cache.noiseLong = buf;
    return buf;
  }

  private getPulseWave(ctx: Ctx, duty: Duty): PeriodicWave { return this.getPulseWaveFrom(ctx, this.g, duty); }
  private getWaveVoice(ctx: Ctx): PeriodicWave { return this.getWaveVoiceFrom(ctx, this.g); }
  private getNoiseBuffer(ctx: Ctx, short: boolean): AudioBuffer { return this.getNoiseBufferFrom(ctx, this.g, short); }

  private buildWaves(ctx: Ctx) {
    for (const duty of [0.125, 0.25, 0.5, 0.75] as Duty[]) this.getPulseWave(ctx, duty);
    this.getWaveVoice(ctx);
    this.getNoiseBuffer(ctx, false);
    this.getNoiseBuffer(ctx, true);
  }

  /** Shared 17-step quantized StereoPannerNode rail per destination (0 panner creations per voice). */
  private getPanDest(ctx: Ctx, dest: AudioNode, pan?: number): AudioNode {
    if (!pan || !Number.isFinite(pan) || typeof ctx.createStereoPanner !== 'function') return dest;
    const clamped = Math.max(-1, Math.min(1, pan));
    const bucket = Math.round(clamped * 8);
    if (bucket === 0) return dest;
    let byBucket = this.g.panRails.get(dest);
    if (!byBucket) { byBucket = new Map(); this.g.panRails.set(dest, byBucket); }
    let p = byBucket.get(bucket);
    if (!p) {
      p = ctx.createStereoPanner();
      p.pan.value = bucket / 8;
      p.connect(dest);
      byBucket.set(bucket, p);
    }
    return p;
  }

  /**
   * Shared linear static lowpass rail per destination (150 Hz grid, Q=0.7).
   * By LTI superposition LPF(x1) + LPF(x2) == LPF(x1 + x2), eliminating per-note BiquadFilterNodes
   * with bit-equivalent tone shaping.
   */
  private getStaticLpDest(ctx: Ctx, dest: AudioNode, lpHz?: number): AudioNode {
    if (lpHz === undefined || !Number.isFinite(lpHz) || lpHz <= 0 || lpHz >= 15000) return dest;
    const capped = this.nyquistCapFor(ctx, lpHz, 16000);
    const bucketHz = Math.max(150, Math.round(capped / 150) * 150);
    let byHz = this.g.lpRails.get(dest);
    if (!byHz) { byHz = new Map(); this.g.lpRails.set(dest, byHz); }
    let f = byHz.get(bucketHz);
    if (!f) {
      f = makeBiquad(ctx, 'lowpass', Math.min(capped, bucketHz), 0.7);
      f.connect(dest);
      byHz.set(bucketHz, f);
    }
    return f;
  }

  private out(ctx: Ctx, node: AudioNode, dest: AudioNode, pan?: number): AudioNode {
    node.connect(this.getPanDest(ctx, dest, pan));
    return node;
  }

  private prepareVoice(
    bus: Bus | undefined,
    explicitSpace: Space | undefined,
    patchSpace: Space | undefined,
    tier: SfxTier | undefined,
    explicitPriority: VoicePriority | undefined,
    soft: boolean | undefined,
    rawAt: number,
    endOffset: number,
    sidechain?: boolean,
  ): { dest: GainNode; at: number; slot: TrackedVoice } | null {
    const sfxTier = bus === 'sfx' ? (tier ?? 'B') : undefined;
    const space = resolveSpace(bus, explicitSpace, patchSpace, sfxTier);
    const dest = this.input(bus, space, sfxTier, sidechain);
    if (!dest) return null;
    if (this.ctx && this.ctx === this.live && this.live.state === 'running') {
      this.checkMasterHealth(false);
    }
    const at = this.safeAt(rawAt);
    const priority: VoicePriority = explicitPriority ?? (sfxTier ? SFX_TIER_PRIORITY[sfxTier] : soft ? 0 : 1);
    const slot = this.reserveVoice(at, at + endOffset, priority, soft, sfxTier, bus);
    if (!slot) return null;
    if (this.ctx && this.ctx === this.live && bus === 'sfx' && space === 'hall') {
      if (!this.g.hallReverb) this.attachHallReverb(this.ctx, getActiveAudioConfig());
      this.connectHallOutput();
      this.g.hallSfxActiveUntil = Math.max(
        this.g.hallSfxActiveUntil,
        at + endOffset + this.effectiveHallSeconds(this.ctx, this.reverbConfig.hallSeconds) + 0.25
      );
    }
    return { dest, at, slot };
  }

  /** Pure dry oscillator/envelope builder shared by live `tone()` and offline sampler baking. */
  renderDryTone(
    ctx: Ctx,
    cache: DryWaveCache,
    opts: {
      voice: 'pulse1' | 'pulse2' | 'wave'; freq: number; at: number; dur: number; vol?: number;
      duty?: Duty; slideTo?: number; vibrato?: number; bus?: Bus; decay?: number;
    },
    cfg: AudioConfig = getActiveAudioConfig(),
  ): { gain: GainNode; sources: AudioScheduledSourceNode[] } | null {
    if (!Number.isFinite(opts.freq) || opts.freq <= 0 || !Number.isFinite(opts.dur) || opts.dur <= 0) return null;
    const dur = Math.max(0.004, opts.dur), at = opts.at;
    const osc = ctx.createOscillator();
    const wave = opts.voice === 'wave' ? this.getWaveVoiceFrom(ctx, cache) : this.getPulseWaveFrom(ctx, cache, opts.duty ?? 0.5);
    if (wave) osc.setPeriodicWave(wave);
    const maxOscHz = cfg.buses.maxOscFreqHz;
    const freq = Math.min(maxOscHz, Math.max(20, opts.freq));
    osc.frequency.setValueAtTime(freq, at);
    if (opts.slideTo !== undefined && Number.isFinite(opts.slideTo) && opts.slideTo > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.min(maxOscHz, Math.max(20, opts.slideTo)), at + dur);
    }
    const sources: AudioScheduledSourceNode[] = [osc];
    if (opts.vibrato && Number.isFinite(opts.vibrato) && opts.vibrato > 0) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.5; lfo.connect(makeGain(ctx, freq * opts.vibrato)).connect(osc.frequency);
      lfo.start(at + Math.min(0.12, dur / 2)); lfo.stop(at + dur + 0.05);
      sources.push(lfo);
    }
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const v = (opts.vol !== undefined && Number.isFinite(opts.vol) ? Math.max(0, opts.vol) : 0.5) * (opts.voice === 'wave' ? 0.9 : 0.35);
    const decay = opts.decay !== undefined && Number.isFinite(opts.decay) ? Math.max(0, Math.min(1, opts.decay)) : 0.35;
    const attackEnd = Math.min(0.005, dur * 0.35);
    const sustainEnd = Math.max(attackEnd + 0.001, Math.min(dur * 0.85, dur - 0.001));
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, v), at + attackEnd);
    g.gain.linearRampToValueAtTime(Math.max(0.0001, v * (1 - decay)), at + sustainEnd);
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    osc.connect(g);
    osc.start(at); osc.stop(at + dur + 0.02);
    return { gain: g, sources };
  }

  /** Pure dry patch synthesizer shared by live `play()` and offline single-pass sampler baking. */
  renderDryPatch(
    ctx: Ctx,
    cache: DryWaveCache,
    p: Patch,
    o: {
      freq: number; at: number; dur: number; vol?: number;
      slideTo?: number; slideFrom?: number; slideDur?: number;
      lpHz?: number; detuneCents?: number;
    },
    cfg: AudioConfig = getActiveAudioConfig(),
  ): { gain: GainNode; sources: OscillatorNode[]; end: number } | null {
    if (!Number.isFinite(o.freq) || o.freq <= 0 || !Number.isFinite(o.dur) || o.dur <= 0) return null;
    const safeDur = Math.max(0.004, o.dur), plucked = p.s === 0;
    const decay = plucked ? Math.min(p.d, safeDur) : p.d;
    const hold = plucked ? decay : Math.max(p.a, safeDur);
    const endOffset = plucked ? p.a + decay * 1.15 + 0.025 : hold + p.r + 0.03;
    const at = o.at, end = at + endOffset;
    const maxOscHz = cfg.buses.maxOscFreqHz;
    const freq = Math.min(maxOscHz, Math.max(20, o.freq));
    const peak = Math.max(0.0001, (o.vol !== undefined && Number.isFinite(o.vol) ? Math.max(0, o.vol) : 1) * p.vol);

    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(peak, at + p.a);
    g.gain.setTargetAtTime(plucked ? 0.0001 : peak * p.s, at + p.a, Math.max(0.005, decay / 3.5));
    if (!plucked) g.gain.setTargetAtTime(0.0001, at + hold, Math.max(0.005, p.r / 4));

    const sources: OscillatorNode[] = [];
    const maxPartialHz = Math.min(9000, ctx.sampleRate * 0.42);
    const hasPartials = Boolean(p.partials && p.partials.some(([ratio]) => freq * ratio < maxPartialHz));
    let stageTarget: AudioNode = g;
    const safeLpHz = o.lpHz !== undefined && Number.isFinite(o.lpHz) && o.lpHz > 0 ? o.lpHz : undefined;
    if (p.lp || (safeLpHz !== undefined && safeLpHz < 16000)) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      const nyqMax = this.nyquistCapFor(ctx, 16000, 16000);
      const patchBase = p.lp ? Math.max(120, Math.min(nyqMax, p.lp.track ? p.lp.hz * freq : p.lp.hz)) : nyqMax;
      const base = safeLpHz !== undefined ? Math.max(120, Math.min(patchBase, safeLpHz)) : patchBase;
      f.Q.value = p.lp?.q ?? 0.7;
      if (p.lp?.env) {
        const envCeil = safeLpHz !== undefined ? Math.min(nyqMax, safeLpHz * 1.45) : nyqMax;
        f.frequency.setValueAtTime(Math.min(envCeil, base * (1 + p.lp.env)), at);
        f.frequency.setTargetAtTime(base, at, Math.max(0.01, (p.lp.decay ?? decay) / 3));
      } else f.frequency.value = base;
      f.connect(g); stageTarget = f;
    }
    let oscTarget: AudioNode = stageTarget;
    if (p.detune || hasPartials) { const pre = makeGain(ctx, p.detune ? 0.7 : 1); pre.connect(stageTarget); oscTarget = pre; }
    const add = (f: number, gain: number, detune = 0, sine = false) => {
      const osc = ctx.createOscillator();
      if (sine || p.osc === 'sine') osc.type = 'sine';
      else if (p.osc === 'pulse' || p.osc === 'wave') {
        const wave = p.osc === 'wave' ? this.getWaveVoiceFrom(ctx, cache) : this.getPulseWaveFrom(ctx, cache, p.duty ?? 0.5);
        if (wave) osc.setPeriodicWave(wave);
      } else osc.type = p.osc;
      const fineDetune = detune + (o.detuneCents ?? 0);
      if (o.slideFrom !== undefined && Number.isFinite(o.slideFrom) && o.slideFrom > 20 && Math.abs(o.slideFrom - freq) > 0.5) {
        osc.frequency.setValueAtTime(Math.min(maxOscHz, Math.max(20, (o.slideFrom * f) / freq)), at);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f), at + Math.max(0.015, o.slideDur !== undefined && Number.isFinite(o.slideDur) ? o.slideDur : 0.055));
      } else osc.frequency.setValueAtTime(f, at);
      if (o.slideTo !== undefined && Number.isFinite(o.slideTo) && o.slideTo > 0) {
        osc.frequency.exponentialRampToValueAtTime(Math.min(maxOscHz, Math.max(20, (o.slideTo * f) / freq)), at + Math.max(0.015, safeDur));
      }
      if (fineDetune) osc.detune.value = fineDetune;
      if (gain === 1) osc.connect(oscTarget); else osc.connect(makeGain(ctx, gain)).connect(oscTarget);
      sources.push(osc);
      return osc;
    };
    const carrier = add(freq, 1);
    if (p.detune) add(freq, 1, p.detune);
    for (const [ratio, gain] of p.partials ?? []) if (freq * ratio < maxPartialHz) add(freq * ratio, gain, 0, true);
    if (p.fm) {
      const modFreq = freq * p.fm.ratio, nyqHard = ctx.sampleRate * 0.42;
      if (modFreq < nyqHard) {
        const nyqStart = ctx.sampleRate * 0.2, nyqKnee = ctx.sampleRate * 0.35;
        const fmScale = modFreq >= nyqKnee ? Math.max(0, ((nyqHard - modFreq) / Math.max(1, nyqHard - nyqKnee)) * 0.15)
          : modFreq > nyqStart ? 1 - 0.85 * ((modFreq - nyqStart) / Math.max(1, nyqKnee - nyqStart)) : 1;
        const effIdx = p.fm.index * fmScale;
        if (effIdx > 0.001) {
          const mod = ctx.createOscillator(), depth = ctx.createGain();
          mod.type = 'sine'; mod.frequency.setValueAtTime(modFreq, at);
          depth.gain.setValueAtTime(freq * effIdx, at);
          depth.gain.setTargetAtTime(freq * effIdx * 0.08, at, Math.max(0.01, p.fm.decay / 3));
          mod.connect(depth).connect(carrier.frequency);
          sources.push(mod);
        }
      }
    }
    if (p.vibrato) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
      lfo.connect(makeGain(ctx, freq * p.vibrato)).connect(carrier.frequency);
      sources.push(lfo);
    }
    for (const src of sources) { src.start(at); src.stop(end); }
    return { gain: g, sources, end };
  }

  /** Pure dry filtered-noise burst builder shared by live `noise()` and offline sampler baking. */
  renderDryNoise(
    ctx: Ctx,
    cache: DryWaveCache,
    opts: {
      at: number; dur: number; vol?: number; short?: boolean;
      filter?: number; sweepTo?: number; type?: 'bandpass' | 'highpass' | 'lowpass'; attack?: number;
    },
    deterministicOffset = false,
  ): { gain: GainNode; sources: AudioScheduledSourceNode[] } | null {
    if (!Number.isFinite(opts.dur) || opts.dur <= 0) return null;
    const dur = Math.max(0.004, opts.dur), at = opts.at;
    const buf = this.getNoiseBufferFrom(ctx, cache, Boolean(opts.short));
    if (!buf) return null;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = opts.type ?? 'bandpass'; f.Q.value = 0.7;
    const filterHz = opts.filter !== undefined && Number.isFinite(opts.filter) && opts.filter > 0 ? opts.filter : 3000;
    f.frequency.setValueAtTime(this.nyquistCapFor(ctx, filterHz, 20000), at);
    if (opts.sweepTo !== undefined && Number.isFinite(opts.sweepTo) && opts.sweepTo > 0) {
      f.frequency.exponentialRampToValueAtTime(this.nyquistCapFor(ctx, opts.sweepTo, 20000), at + dur);
    }
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    const v = Math.max(0.0001, (opts.vol !== undefined && Number.isFinite(opts.vol) ? Math.max(0, opts.vol) : 0.4) * 0.5);
    const attack = opts.attack !== undefined && Number.isFinite(opts.attack) && opts.attack > 0 ? Math.min(opts.attack, dur * 0.95) : 0;
    if (attack > 0) {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(v, at + attack);
      g.gain.setTargetAtTime(0.0001, at + attack, 0.02);
    } else {
      g.gain.setValueAtTime(v, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    }
    src.connect(f).connect(g);
    src.start(at, deterministicOffset ? 0 : Math.random() * 0.5);
    src.stop(at + dur + 0.02);
    return { gain: g, sources: [src] };
  }

  /**
   * Play a pre-baked PCM AudioBuffer using just 2 Web Audio nodes (AudioBufferSourceNode -> GainNode),
   * with optional pitch-shifting (`rate`), pitch glides, duration gating, lowpass, panning, and full
   * priority/bus/space routing.
   */
  playSample(opts: {
    buffer: AudioBuffer;
    at: number;
    dur?: number;
    release?: number;
    vol?: number;
    rate?: number;
    slideFromRate?: number;
    slideDur?: number;
    slideToRate?: number;
    lpHz?: number;
    bus?: Bus;
    space?: Space;
    patchSpace?: Space;
    tier?: SfxTier;
    priority?: VoicePriority;
    pan?: number;
    sidechain?: boolean;
    soft?: boolean;
  }): boolean {
    const ctx = this.ctx;
    if (!ctx || !opts.buffer || !Number.isFinite(opts.at)) return false;
    const rate = opts.rate !== undefined && Number.isFinite(opts.rate) && opts.rate > 0
      ? Math.max(0.25, Math.min(4, opts.rate))
      : 1;
    const minRate = opts.slideToRate !== undefined && Number.isFinite(opts.slideToRate) && opts.slideToRate > 0
      ? Math.min(rate, Math.max(0.25, Math.min(4, opts.slideToRate)))
      : rate;
    const bufDur = Math.max(0.004, opts.buffer.duration / Math.max(0.25, minRate));
    const gated = opts.dur !== undefined && Number.isFinite(opts.dur) && opts.dur > 0 && opts.dur < bufDur - 0.01;
    const hold = gated ? Math.max(0.004, opts.dur!) : bufDur;
    const rel = Math.max(0.012, Math.min(0.5, opts.release !== undefined && Number.isFinite(opts.release) ? opts.release : 0.04));
    const endOffset = gated ? Math.min(bufDur + 0.015, hold + rel + 0.025) : bufDur + 0.015;

    const prep = this.prepareVoice(opts.bus, opts.space, opts.patchSpace, opts.tier, opts.priority, opts.soft, opts.at, endOffset, opts.sidechain);
    if (!prep) return false;
    const { dest, at, slot } = prep;
    const peak = Math.max(0.0001, opts.vol !== undefined && Number.isFinite(opts.vol) ? Math.max(0, opts.vol) : 1);

    const src = ctx.createBufferSource();
    src.buffer = opts.buffer;
    const pr = src.playbackRate;
    if (opts.slideFromRate !== undefined && Number.isFinite(opts.slideFromRate) && opts.slideFromRate > 0 && Math.abs(opts.slideFromRate - rate) > 0.002) {
      const fromRate = Math.max(0.25, Math.min(4, opts.slideFromRate));
      pr.setValueAtTime(fromRate, at);
      pr.exponentialRampToValueAtTime(rate, at + Math.max(0.015, opts.slideDur !== undefined && Number.isFinite(opts.slideDur) ? opts.slideDur : 0.055));
    } else if (Math.abs(rate - 1) > 0.0005) {
      try { pr.setValueAtTime(rate, at); } catch { pr.value = rate; }
    }
    if (opts.slideToRate !== undefined && Number.isFinite(opts.slideToRate) && opts.slideToRate > 0 && Math.abs(opts.slideToRate - rate) > 0.002) {
      const toRate = Math.max(0.25, Math.min(4, opts.slideToRate));
      try { pr.exponentialRampToValueAtTime(toRate, at + Math.max(0.015, hold)); } catch { /* ignore */ }
    }

    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(peak, at);
    if (gated) g.gain.setTargetAtTime(0.0001, at + hold, Math.max(0.005, rel / 4));

    const targetDest = this.getStaticLpDest(ctx, dest, opts.lpHz);
    src.connect(g);
    slot.outNode = this.out(ctx, g, targetDest, opts.pan);
    src.start(at);
    src.stop(at + endOffset);
    slot.gain = g;
    slot.sources = [src];
    return true;
  }

  tone(opts: {
    voice: 'pulse1' | 'pulse2' | 'wave'; freq: number; at: number; dur: number; vol?: number;
    duty?: Duty; slideTo?: number; vibrato?: number; bus?: Bus; space?: Space; tier?: SfxTier;
    priority?: VoicePriority; pan?: number; soft?: boolean; decay?: number;
  }) {
    const ctx = this.ctx;
    if (!ctx || !Number.isFinite(opts.freq) || opts.freq <= 0 || !Number.isFinite(opts.dur) || opts.dur <= 0) return;
    const dur = Math.max(0.004, opts.dur);
    const prep = this.prepareVoice(opts.bus, opts.space, undefined, opts.tier, opts.priority, opts.soft, opts.at, dur);
    if (!prep) return;
    const { dest, at, slot } = prep;
    const rendered = this.renderDryTone(ctx, this.g, { ...opts, at, dur });
    if (!rendered) return;
    slot.outNode = this.out(ctx, rendered.gain, dest, opts.pan);
    slot.gain = rendered.gain;
    slot.sources = rendered.sources;
  }

  play(
    p: Patch,
    o: {
      freq: number; at: number; dur: number; vol?: number; pan?: number; bus?: Bus; space?: Space;
      tier?: SfxTier; priority?: VoicePriority; slideTo?: number; slideFrom?: number; slideDur?: number;
      lpHz?: number; detuneCents?: number; sidechain?: boolean; soft?: boolean;
    }
  ) {
    const ctx = this.ctx;
    if (!ctx || !Number.isFinite(o.freq) || o.freq <= 0 || !Number.isFinite(o.dur) || o.dur <= 0) return;
    const safeDur = Math.max(0.004, o.dur), plucked = p.s === 0;
    const decay = plucked ? Math.min(p.d, safeDur) : p.d;
    const hold = plucked ? decay : Math.max(p.a, safeDur);
    const endOffset = plucked ? p.a + decay * 1.15 + 0.025 : hold + p.r + 0.03;
    const prep = this.prepareVoice(o.bus, o.space, p.space, o.tier, o.priority, o.soft, o.at, endOffset, o.sidechain);
    if (!prep) return;
    const { dest, at, slot } = prep;
    const rendered = this.renderDryPatch(ctx, this.g, p, { ...o, at, dur: safeDur });
    if (!rendered) return;
    slot.outNode = this.out(ctx, rendered.gain, dest, o.pan);
    slot.gain = rendered.gain;
    slot.sources = rendered.sources;
  }

  noise(opts: {
    at: number; dur: number; vol?: number; short?: boolean; bus?: Bus; space?: Space;
    tier?: SfxTier; priority?: VoicePriority; pan?: number; filter?: number; sweepTo?: number;
    type?: 'bandpass' | 'highpass' | 'lowpass'; attack?: number; soft?: boolean;
  }) {
    const ctx = this.ctx;
    if (!ctx || !Number.isFinite(opts.dur) || opts.dur <= 0) return;
    const dur = Math.max(0.004, opts.dur);
    const prep = this.prepareVoice(opts.bus, opts.space, undefined, opts.tier, opts.priority, opts.soft, opts.at, dur);
    if (!prep) return;
    const { dest, at, slot } = prep;
    const rendered = this.renderDryNoise(ctx, this.g, { ...opts, at, dur }, false);
    if (!rendered) return;
    slot.outNode = this.out(ctx, rendered.gain, dest, opts.pan);
    slot.gain = rendered.gain;
    slot.sources = rendered.sources;
  }

  tapAudioStream(): { stream: MediaStream; disconnect: () => void } | null {
    this.ensure();
    const ctx = this.ctx as (AudioContext & { createMediaStreamDestination?: () => MediaStreamAudioDestinationNode }) | null;
    if (!ctx || !this.g.monitorGain || typeof ctx.createMediaStreamDestination !== 'function') return null;
    try {
      const dest = ctx.createMediaStreamDestination();
      this.g.monitorGain.connect(dest);
      return { stream: dest.stream, disconnect: () => { try { this.g.monitorGain?.disconnect(dest); } catch { /* ignore */ } } };
    } catch { return null; }
  }
}

export const chip = new Chip();

registerAudioEngineSync((cfg) => { chip.applyAudioConfig(cfg); });
