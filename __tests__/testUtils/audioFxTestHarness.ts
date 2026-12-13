/**
 * Shared test builders & harnesses for Audio, Rig, FX, Wardrobe, and UI/Lab suites.
 * Complements `./mockPresets` and `./adventureFight`.
 */
import React from 'react';
import { Platform } from 'react-native';
import { cleanup } from '@testing-library/react-native';
import type { SharedValue } from 'react-native-reanimated';
import { chip } from '@/audio/chip';
import { AudioConfigStore } from '@/audio/config';
import { NO_ALERTS, type FightMood, type Mix } from '@/audio/director';
import { SONG_PACKS, type SynthwaveSongId } from '@/audio/songPacks';
import type { SynthwaveConductor } from '@/audio/synthwaveConductor';
import type { Anchors } from '@/adventure/fx/anchors';
import type { AnchorName, Rect } from '@/adventure/fx/types';
import type { DopamineBurstPayload, WeaponVfxProfile } from '@/adventure/fx/dopamineMax/types';
import type { SetIgnition } from '@/adventure/types';
import type { ReactionChannels } from '@/components/creatures/useCreatureMotion';
import type { Card } from '@/types';
import type { HapticsModuleLike } from '@/utils/haptics';
import { wrapSafeArea } from './mockPresets';

export interface AudioParamLogEntry { fn: string; value: number; time: number }
export interface InspectableAudioParam {
  value: number;
  __isAudioParam: true;
  setValueAtTime: jest.Mock;
  linearRampToValueAtTime: jest.Mock;
  exponentialRampToValueAtTime: jest.Mock;
  setTargetAtTime: jest.Mock;
  cancelScheduledValues: jest.Mock;
  cancelAndHoldAtTime?: jest.Mock;
}
export interface RecordedOsc {
  type: string; freq: number; targetIsParam: boolean; startAt: number; stopAt: number;
  start: jest.Mock; stop: jest.Mock; disconnect: jest.Mock; frequencyCalls: AudioParamLogEntry[];
}
export interface InspectableAudioContextOpts {
  sampleRate?: number; initialTime?: number; state?: AudioContextState;
  withCancelAndHold?: boolean; strict?: boolean; autoResolveResume?: boolean;
  offline?: boolean; startRendering?: () => Promise<AudioBuffer>; failOnSourceIndex?: number;
}
export interface InspectableAudioContext {
  ctx: AudioContext & { currentTime: number; state: AudioContextState };
  state: AudioContextState;
  currentTime: number;
  oscs: RecordedOsc[];
  bufferSources: { loop: boolean; start: jest.Mock; stop: jest.Mock; disconnect: jest.Mock; onended: (() => void) | null }[];
  sources: { loop: boolean; start: jest.Mock; stop: jest.Mock; disconnect: jest.Mock; onended: (() => void) | null }[];
  gains: { gain: InspectableAudioParam; isModDepth?: boolean; connect: jest.Mock; disconnect: jest.Mock; gainCalls: AudioParamLogEntry[] }[];
  filters: { type: string; frequency: InspectableAudioParam; Q: InspectableAudioParam; gain: InspectableAudioParam }[];
  compressors: { threshold: InspectableAudioParam; knee: InspectableAudioParam; ratio: InspectableAudioParam; attack: InspectableAudioParam; release: InspectableAudioParam }[];
  shapers: { curve: Float32Array | null; oversample: string }[];
  convolvers: { buffer: { length: number } | null }[];
  delays: { delayTime: InspectableAudioParam }[];
  oscStopCalls: { stopAt?: number }[];
  stateListeners: (() => void)[];
  resumeMock: jest.Mock;
  suspendMock: jest.Mock;
  resolveResume: () => void;
  emitStateChange: () => void;
}

export function createInspectableAudioContext(opts: InspectableAudioContextOpts = {}): InspectableAudioContext {
  const { sampleRate = 44100, initialTime = 1.0, withCancelAndHold = true, strict = false, autoResolveResume = true } = opts;
  const oscs: RecordedOsc[] = [];
  const bufferSources: InspectableAudioContext['bufferSources'] = [];
  const sources: InspectableAudioContext['sources'] = [];
  const gains: InspectableAudioContext['gains'] = [];
  const filters: InspectableAudioContext['filters'] = [];
  const compressors: InspectableAudioContext['compressors'] = [];
  const shapers: InspectableAudioContext['shapers'] = [];
  const convolvers: InspectableAudioContext['convolvers'] = [];
  const delays: InspectableAudioContext['delays'] = [];
  const oscStopCalls: { stopAt?: number }[] = [];
  const stateListeners: (() => void)[] = [];
  let sourceCount = 0;
  let pendingResume: (() => void) | null = null;

  const mkParam = (initial = 0, log?: AudioParamLogEntry[]): InspectableAudioParam => {
    let lastTime = -Infinity;
    const p: InspectableAudioParam = {
      value: initial, __isAudioParam: true,
      setValueAtTime: jest.fn((v: number, t = 0) => {
        if (strict && (!Number.isFinite(v) || !Number.isFinite(t))) throw new TypeError(`Non-finite setValueAtTime(${v}, ${t})`);
        p.value = v; log?.push({ fn: 'setValueAtTime', value: v, time: t }); lastTime = t;
      }),
      linearRampToValueAtTime: jest.fn((v: number, t = 0) => {
        if (strict && (!Number.isFinite(v) || !Number.isFinite(t))) throw new TypeError(`Non-finite linearRamp(${v}, ${t})`);
        if (strict && t < lastTime - 1e-9) throw new RangeError(`Non-monotone linearRamp ${t} < ${lastTime}`);
        log?.push({ fn: 'linearRampToValueAtTime', value: v, time: t }); lastTime = t;
      }),
      exponentialRampToValueAtTime: jest.fn((v: number, t = 0) => {
        if (strict && (!Number.isFinite(v) || v <= 0 || !Number.isFinite(t))) throw new RangeError(`Invalid exponentialRamp(${v}, ${t})`);
        log?.push({ fn: 'exponentialRampToValueAtTime', value: v, time: t }); lastTime = t;
      }),
      setTargetAtTime: jest.fn((v: number, t = 0, tc = 0.01) => {
        if (strict && (!Number.isFinite(v) || !Number.isFinite(t) || !Number.isFinite(tc) || tc <= 0)) throw new RangeError(`Invalid setTargetAtTime(${v}, ${t}, ${tc})`);
        log?.push({ fn: 'setTargetAtTime', value: v, time: t });
      }),
      cancelScheduledValues: jest.fn(),
    };
    if (withCancelAndHold) p.cancelAndHoldAtTime = jest.fn();
    return p;
  };
  const mkNode = <T extends Record<string, unknown>>(extra: T) => ({ connect: jest.fn((dest: unknown) => dest), disconnect: jest.fn(), ...extra });

  const h: InspectableAudioContext = {
    ctx: null as unknown as AudioContext & { currentTime: number; state: AudioContextState },
    state: opts.state ?? 'running', currentTime: initialTime,
    oscs, bufferSources, sources, gains, filters, compressors, shapers, convolvers, delays, oscStopCalls, stateListeners,
    resumeMock: jest.fn(), suspendMock: jest.fn(),
    resolveResume: () => { const fn = pendingResume; pendingResume = null; fn?.(); },
    emitStateChange: () => stateListeners.forEach(fn => fn()),
  };
  h.suspendMock = jest.fn(async () => { h.state = 'suspended'; });
  h.resumeMock = jest.fn(() => autoResolveResume
    ? ((h.state = 'running'), Promise.resolve())
    : new Promise<void>(resolve => { pendingResume = () => { h.state = 'running'; resolve(); }; }));

  const ctxObj: Record<string, unknown> = {
    sampleRate,
    get currentTime() { return h.currentTime; }, set currentTime(v: number) { h.currentTime = v; },
    get state() { return h.state; }, set state(v: AudioContextState) { h.state = v; },
    destination: mkNode({ channelCount: 2 }), resume: h.resumeMock, suspend: h.suspendMock,
    addEventListener: (ev: string, fn: () => void) => { if (ev === 'statechange') stateListeners.push(fn); },
    removeEventListener: (ev: string, fn: () => void) => {
      if (ev === 'statechange') { const i = stateListeners.indexOf(fn); if (i >= 0) stateListeners.splice(i, 1); }
    },
    createGain: jest.fn(() => {
      const gainCalls: AudioParamLogEntry[] = [];
      const g = mkNode({ gain: mkParam(1, gainCalls), channelCount: 2, channelCountMode: 'max', channelInterpretation: 'speakers', isModDepth: false, gainCalls });
      g.connect = jest.fn((dest: unknown) => { if (dest && typeof dest === 'object' && '__isAudioParam' in dest) g.isModDepth = true; return dest; });
      gains.push(g); return g;
    }),
    createBiquadFilter: jest.fn(() => { const f = mkNode({ type: 'lowpass', frequency: mkParam(350), Q: mkParam(1), gain: mkParam(0) }); filters.push(f); return f; }),
    createDynamicsCompressor: jest.fn(() => { const c = mkNode({ threshold: mkParam(-24), knee: mkParam(30), ratio: mkParam(12), attack: mkParam(0.003), release: mkParam(0.25) }); compressors.push(c); return c; }),
    createWaveShaper: jest.fn(() => { const s = mkNode({ curve: null as Float32Array | null, oversample: 'none' }); shapers.push(s); return s; }),
    createConvolver: jest.fn(() => { const c = mkNode({ buffer: null as { length: number } | null }); convolvers.push(c); return c; }),
    createDelay: jest.fn(() => { const d = mkNode({ delayTime: mkParam(0) }); delays.push(d); return d; }),
    createStereoPanner: jest.fn(() => mkNode({ pan: mkParam(0) })),
    createAnalyser: jest.fn(() => mkNode({ fftSize: 256, smoothingTimeConstant: 0.8, getFloatTimeDomainData: jest.fn() })),
    createPeriodicWave: jest.fn(() => ({})),
    createBuffer: jest.fn((ch: number, len: number, sr = sampleRate) => {
      const chans = Array.from({ length: Math.max(1, ch) }, () => new Float32Array(len));
      return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (c = 0) => chans[c] ?? chans[0] };
    }),
    createBufferSource: jest.fn(() => {
      sourceCount += 1;
      if (opts.failOnSourceIndex && sourceCount === opts.failOnSourceIndex) throw new Error('Injected createBufferSource failure');
      const s = mkNode({ buffer: null, loop: false, playbackRate: mkParam(1), start: jest.fn(), stop: jest.fn(), onended: null });
      bufferSources.push(s); sources.push(s); return s;
    }),
    createOscillator: jest.fn(() => {
      const frequencyCalls: AudioParamLogEntry[] = [];
      const freq = mkParam(440, frequencyCalls);
      const start = jest.fn((at = 0) => { rec.startAt = at; });
      const stop = jest.fn((at?: number) => { rec.stopAt = at ?? 0; oscStopCalls.push({ stopAt: at }); });
      const disconnect = jest.fn();
      const rec: RecordedOsc = { type: 'sine', freq: 440, targetIsParam: false, startAt: 0, stopAt: 0, start, stop, disconnect, frequencyCalls };
      const origSet = freq.setValueAtTime;
      freq.setValueAtTime = jest.fn((v: number, at?: number) => { rec.freq = v; origSet(v, at); });
      const osc = {
        get type() { return rec.type; }, set type(v: string) { rec.type = v; },
        frequency: freq, detune: mkParam(0), setPeriodicWave: jest.fn(), start, stop, disconnect, onended: null,
        connect: jest.fn((dest: unknown) => {
          const d = dest as { connect?: (next: unknown) => unknown } | null;
          const origDest = d?.connect;
          if (typeof origDest === 'function') {
            d!.connect = jest.fn((next: unknown) => {
              if (next && typeof next === 'object' && '__isAudioParam' in next) rec.targetIsParam = true;
              return origDest.call(d, next);
            });
          }
          return dest;
        }),
      };
      oscs.push(rec);
      sources.push(osc as unknown as InspectableAudioContext['sources'][number]);
      return osc;
    }),
  };

  if (opts.offline) {
    ctxObj.startRendering = opts.startRendering ?? jest.fn(() => Promise.resolve({
      numberOfChannels: 1, length: 1024, sampleRate, duration: 1024 / sampleRate, getChannelData: () => new Float32Array(1024),
    } as unknown as AudioBuffer));
  }
  h.ctx = ctxObj as unknown as AudioContext & { currentTime: number; state: AudioContextState };
  return h;
}

export function withAudioCtx<T>(opts: InspectableAudioContextOpts, fn: (mock: InspectableAudioContext) => T): T {
  const mock = createInspectableAudioContext(opts);
  const restore = chip.useContext(mock.ctx);
  try { return fn(mock); } finally { restore(); }
}

export interface WebAudioEnvOpts {
  AudioContextCtor?: unknown; OfflineAudioContextCtor?: unknown; navigator?: Record<string, unknown>; resetChip?: boolean;
}

export async function withWebAudioEnv<T>(opts: WebAudioEnvOpts, fn: () => T | Promise<T>): Promise<T> {
  const origOS = Platform.OS;
  const g = globalThis as unknown as { AudioContext?: unknown; OfflineAudioContext?: unknown; window?: Record<string, unknown>; navigator?: unknown };
  const [origCtor, origWinCtor, origOff, origWinOff, origNav] = [g.AudioContext, g.window?.AudioContext, g.OfflineAudioContext, g.window?.OfflineAudioContext, g.navigator];
  const c = chip as unknown as { live: AudioContext | null; ctx: BaseAudioContext | null; gestureUnlocked: boolean; autoplayBlocked: boolean; lastAwaitingGesture: boolean; lastLiveState: string | null };
  const prev = { live: c.live, ctx: c.ctx, gestureUnlocked: c.gestureUnlocked, autoplayBlocked: c.autoplayBlocked, lastAwaitingGesture: c.lastAwaitingGesture, lastLiveState: c.lastLiveState };

  if (opts.resetChip !== false) Object.assign(c, { live: null, ctx: null, gestureUnlocked: false, autoplayBlocked: false, lastAwaitingGesture: false, lastLiveState: null });
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  if ('AudioContextCtor' in opts) { g.AudioContext = opts.AudioContextCtor; if (g.window) g.window.AudioContext = opts.AudioContextCtor; }
  if ('OfflineAudioContextCtor' in opts) { g.OfflineAudioContext = opts.OfflineAudioContextCtor; if (g.window) g.window.OfflineAudioContext = opts.OfflineAudioContextCtor; }
  if ('navigator' in opts) Object.defineProperty(globalThis, 'navigator', { value: opts.navigator, configurable: true });
  try {
    return await fn();
  } finally {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    g.AudioContext = origCtor; if (g.window) g.window.AudioContext = origWinCtor;
    g.OfflineAudioContext = origOff; if (g.window) g.window.OfflineAudioContext = origWinOff;
    Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
    Object.assign(c, prev);
  }
}

export const makeMood = (over: Partial<FightMood> = {}): FightMood => ({
  arrangement: 'meadow', boss: false, status: 'playing', paused: false, hearts: 4, maxHearts: 4,
  timeLeft: 120, timeTotal: 120, foeHp: 1, wave: 0, waves: 2, combo: 0, hotStreak: false,
  evolutions: [], evolutionEndsMs: Infinity, idleMs: 0, frozen: false, weapons: [], alerts: NO_ALERTS, ...over,
});

export type MusicLayerKey = keyof ReturnType<typeof AudioConfigStore.getDraft>['musicLayers']['layers'];
export const muteMusicLayers = (...layers: MusicLayerKey[]) => AudioConfigStore.update(d => { for (const k of layers) d.musicLayers.layers[k].enabled = false; });

export const runConductorBars = (
  conductor: SynthwaveConductor, songId: SynthwaveSongId, mix: Mix, bars: number,
  opts: {
    startBar?: number; heat?: ReadonlyMap<string, number>; soloWeaponId?: string | null; menuWeapons?: string[];
    env?: Partial<{ intensity: number; lead: number; arp: number; counter: number; drums: number }>;
    onBeforeStep?: (bar: number, s16: number) => void; onStep?: (bar: number, s16: number) => void;
  } = {}
) => {
  const pack = SONG_PACKS[songId];
  const sd = 60 / pack.meta.bpm / 4;
  const startBar = opts.startBar ?? 0;
  const env = { intensity: mix.intensity, lead: mix.lead ? mix.leadGain : 0, arp: mix.arp ? 1 : 0, counter: mix.counter ? 1 : 0, drums: mix.drums, ...opts.env };
  const heat = opts.heat ?? new Map<string, number>();
  for (let b = startBar; b < startBar + bars; b++) {
    for (let s16 = 0; s16 < 16; s16++) {
      opts.onBeforeStep?.(b, s16);
      const step = b * 16 + s16;
      conductor.playStep({ pack, step, t: 1 + step * sd, sd, mix, menuWeapons: opts.menuWeapons, env, slowMo: 1, heat, soloWeaponId: opts.soloWeaponId ?? null });
      opts.onStep?.(b, s16);
    }
  }
};

export const mkCard = (id: string, shape: Card['shape'] = 'oval', color: Card['color'] = 'red', number: Card['number'] = 1, extra: Partial<Card> = {}): Card =>
  ({ id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra });

export const makeStubAnchors = (rects: Partial<Record<AnchorName, Rect>> = {}): Anchors => {
  const listeners = new Map<string, Set<() => void>>();
  return {
    rootRef: () => {}, ref: () => () => {}, measure: () => {},
    rect: name => rects[name] ?? null,
    bump: name => listeners.get(name)?.forEach(fn => fn()),
    onBump: (name, fn) => {
      const s = listeners.get(name) ?? new Set(); s.add(fn); listeners.set(name, s);
      return () => { s.delete(fn); };
    },
  };
};

export const makeIgnition = (over: Partial<SetIgnition> = {}): SetIgnition => ({
  id: 77,
  math: {
    cards: 3, baseCards: 3, collateral: {}, flatBonus: 6, flatItems: [{ label: 'Heavy Hitter', amount: 6 }],
    multiplier: 2, multItems: [{ label: 'Rainbow Strike', amount: 2 }], rainbow: true, extra: 0, hit: 18,
    diffTraits: 3, sinceLastMs: 1200, combo: 2,
  },
  turnDamage: 18, lethal: true, isBossOrElite: false, foeName: 'Iron Shell', ...over,
});

export const makeMockHaptics = (): HapticsModuleLike & { impactAsync: jest.Mock; notificationAsync: jest.Mock; selectionAsync: jest.Mock } => ({
  ImpactFeedbackStyle: { Light: 'L', Medium: 'M', Heavy: 'H' },
  NotificationFeedbackType: { Success: 'S', Error: 'E', Warning: 'W' },
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
});

export const SAMPLE_DOPAMINE_SLOTS: Rect[] = [{ x: 60, y: 180, w: 84, h: 112 }, { x: 164, y: 180, w: 84, h: 112 }, { x: 268, y: 180, w: 84, h: 112 }];
export const SAMPLE_DOPAMINE_BOARD: Rect = { x: 40, y: 160, w: 332, h: 380 };

export const makeDopamineProfile = (overrides: Partial<WeaponVfxProfile> = {}): WeaponVfxProfile => ({
  primaryColor: '#FF6B1A', secondaryColor: '#FFD60A', coreColor: '#FFFDF5', inkColor: '#161412',
  destruction: 'shatter-blast', signature: 'blast-crater', tether: 'beam',
  particles: { primary: 'shard', secondary: 'spark', count: 14, pattern: 'radial', speedMin: 140, speedMax: 320, gravity: 420, drag: 0.94, sizeMin: 6, sizeMax: 12, ttlMs: 520 },
  ...overrides,
});

export const makeDopamineBurst = (overrides: Partial<DopamineBurstPayload> = {}): DopamineBurstPayload => ({
  id: 'burst-1', profile: makeDopamineProfile(), sourcePoint: { x: 120, y: 80 }, slotRects: SAMPLE_DOPAMINE_SLOTS,
  targetPoint: { x: 320, y: 90 }, boardRect: SAMPLE_DOPAMINE_BOARD, step: 0, bigTier: 0, isLeadSet: false, isRainbow: false, delayMs: 0, seed: 133742,
  ...overrides,
});

export const makeReactionChannels = (): ReactionChannels => {
  const sv = (initial: number) => ({ value: initial }) as unknown as SharedValue<number>;
  return { bodyTx: sv(0), bodyTy: sv(0), reactionScaleY: sv(1), bodyRotate: sv(0), headRotate: sv(0), headTy: sv(0), leftEarExtra: sv(0), rightEarExtra: sv(0), tailExtra: sv(0), pawBounce: sv(0) };
};

export interface DispatchKeyOpts { repeat?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean; defaultPrevented?: boolean; target?: { tagName?: string; isContentEditable?: boolean } | null }
export interface WebKeyEnv { dispatchKey: (key: string, opts?: DispatchKeyOpts) => boolean; listenerCount: (type?: string) => number }

export function withWebKeyEnv<T>(fn: (win: WebKeyEnv) => T): T {
  const { __resetKeyboardNavForTests } = require('@/hooks/useKeyboardNav') as typeof import('@/hooks/useKeyboardNav');
  const origOs = Platform.OS;
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const hadWindow = 'window' in g && g.window !== undefined;
  const targetWin = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
  const [origAdd, origRemove, origMatchMedia] = [targetWin.addEventListener, targetWin.removeEventListener, targetWin.matchMedia];
  const listeners = new Map<string, Set<(e: unknown) => void>>();

  targetWin.addEventListener = (type: string, cb: (e: unknown) => void) => {
    const set = listeners.get(type) ?? new Set(); set.add(cb); listeners.set(type, set);
  };
  targetWin.removeEventListener = (type: string, cb: (e: unknown) => void) => { listeners.get(type)?.delete(cb); };
  targetWin.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });

  const dispatchKey = (key: string, opts?: DispatchKeyOpts) => {
    const prevented = { value: Boolean(opts?.defaultPrevented) };
    const event = {
      key, repeat: Boolean(opts?.repeat), metaKey: Boolean(opts?.metaKey), ctrlKey: Boolean(opts?.ctrlKey), altKey: Boolean(opts?.altKey),
      get defaultPrevented() { return prevented.value; },
      target: opts?.target ?? null,
      preventDefault: () => { prevented.value = true; }, stopPropagation: () => {},
    };
    const set = listeners.get('keydown');
    if (set) [...set].forEach(cb => cb(event));
    return prevented.value;
  };
  const listenerCount = (type = 'keydown') => listeners.get(type)?.size ?? 0;
  const restoreEnv = () => {
    __resetKeyboardNavForTests();
    (Platform as { OS: string }).OS = origOs;
    if (hadWindow) Object.assign(targetWin, { addEventListener: origAdd, removeEventListener: origRemove, matchMedia: origMatchMedia });
    else delete g.window;
  };
  const restore = () => { cleanup(); restoreEnv(); };
  (Platform as { OS: string }).OS = 'web';
  try {
    const res = fn({ dispatchKey, listenerCount });
    if (res && typeof (res as unknown as Promise<unknown>).then === 'function') {
      return (res as unknown as Promise<unknown>).finally(async () => { await cleanup(); restoreEnv(); }) as unknown as T;
    }
    restore(); return res;
  } catch (err) { restore(); throw err; }
}

export function withWebReducedMotion(reduced: boolean, fn: () => void): void {
  const origOs = Platform.OS;
  const g = globalThis as unknown as { window?: Record<string, unknown> };
  const hadWindow = 'window' in g && g.window !== undefined;
  const win = (hadWindow ? g.window! : (g.window = {})) as Record<string, unknown>;
  const origMatchMedia = win.matchMedia;
  win.matchMedia = () => ({ matches: reduced, addEventListener: () => {}, removeEventListener: () => {} });
  (Platform as { OS: string }).OS = 'web';
  try { fn(); } finally {
    (Platform as { OS: string }).OS = origOs;
    if (hadWindow) win.matchMedia = origMatchMedia; else delete g.window;
  }
}

export type JsonTreeNode = { type?: string; props?: Record<string, unknown>; children?: (JsonTreeNode | string)[] | null };
export function walkJson(node: JsonTreeNode | JsonTreeNode[] | string | null | undefined, visit: (n: JsonTreeNode) => void): void {
  if (!node || typeof node === 'string') return;
  if (Array.isArray(node)) { for (const c of node) walkJson(c, visit); return; }
  visit(node);
  if (Array.isArray(node.children)) for (const c of node.children) walkJson(c, visit);
}
export function collectAllText(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string' || typeof node === 'number') { const s = String(node).trim(); if (s) out.push(s); return out; }
  if (Array.isArray(node)) { for (const c of node) collectAllText(c, out); return out; }
  if (typeof node === 'object' && 'children' in node && (node as { children?: unknown[] }).children) collectAllText((node as { children?: unknown[] }).children, out);
  return out;
}
export const wrapWardrobe = (node: React.ReactElement): React.ReactElement => {
  const { WardrobeProvider } = require('@/context/WardrobeContext') as typeof import('@/context/WardrobeContext');
  return wrapSafeArea(React.createElement(WardrobeProvider, null, node));
};
export async function withWebGlobals<T>(patch: Record<string, unknown>, fn: () => T | Promise<T>): Promise<T> {
  const origOs = Platform.OS;
  const g = globalThis as Record<string, unknown>;
  const saved = Object.keys(patch).map(k => [k, k in g, g[k]] as const);
  (Platform as { OS: string }).OS = 'web';
  for (const [k, v] of Object.entries(patch)) g[k] = v;
  try { return await fn(); } finally {
    (Platform as { OS: string }).OS = origOs;
    for (const [k, had, val] of saved) { if (had) g[k] = val; else delete g[k]; }
  }
}
