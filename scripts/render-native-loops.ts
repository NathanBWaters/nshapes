#!/usr/bin/env npx tsx
/**
 * Reproducible offline synthesizer for native iOS/Android `.m4a` audio packs ([AU-02]).
 * Synthesizes seamless bar-aligned biome BGM loops + curated SFX cues through [AU-14]/[AU-15].
 * Usage: npx tsx scripts/render-native-loops.ts
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Duty, Patch } from '../src/audio/chip';
import { worldTone } from '../src/audio/director';
import type { InstrumentId } from '../src/audio/instruments';
import { ARRANGEMENTS, THEME, THEME_B, type Arrangement } from '../src/audio/songs';
import { chordRoot, degreeToFreq, ladderDegree, parseNote, strum, type ModeName } from '../src/audio/theory';

const SR = 44100;
const OUT_LOOPS_DIR = path.resolve(process.cwd(), 'assets/sounds/native/loops');
const OUT_CUES_DIR = path.resolve(process.cwd(), 'assets/sounds/native/cues');
const MAX_OSC_FREQ_HZ = 4200;
const SOFT_CLIP_CEILING = Math.pow(10, -0.3 / 20);
const MASTER_BUS = {
  gain: 0.88, hpfHz: 70, hpfQ: 0.707, presenceHz: 4000, presenceQ: 0.9, presenceGainDb: -3,
  lpfHz: 10500, limiterThreshold: -6, limiterRatio: 20, limiterAttack: 0.001, limiterRelease: 0.09, softClipDrive: 1.15,
} as const;

const foldFreq = (freq: number, maxHz = 2600): number => {
  if (!Number.isFinite(freq) || freq <= 0 || maxHz <= 0) return freq;
  let f = freq;
  while (f > maxHz) f /= 2;
  return f;
};

const INSTRUMENTS: Record<string, Patch> = {
  bell: { osc: 'sine', fm: { ratio: 3.5, index: 2.2, decay: 0.35 }, a: 0.002, d: 1.1, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  glock: { osc: 'sine', partials: [[4, 0.28]], fm: { ratio: 7, index: 0.6, decay: 0.05 }, a: 0.001, d: 0.5, s: 0, r: 0.1, vol: 0.2, space: 'hall' },
  celesta: { osc: 'triangle', fm: { ratio: 4, index: 0.9, decay: 0.12 }, a: 0.002, d: 0.7, s: 0, r: 0.1, vol: 0.2, space: 'room' },
  kalimba: { osc: 'sine', fm: { ratio: 2.76, index: 1.3, decay: 0.06 }, a: 0.001, d: 0.42, s: 0, r: 0.1, vol: 0.24, space: 'room' },
  marimba: { osc: 'sine', partials: [[4, 0.22]], fm: { ratio: 1, index: 0.7, decay: 0.03 }, a: 0.001, d: 0.28, s: 0, r: 0.05, vol: 0.27, space: 'room' },
  vibes: { osc: 'sine', fm: { ratio: 4, index: 0.45, decay: 0.3 }, vibrato: 0.004, a: 0.003, d: 1.3, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  steel: { osc: 'sine', partials: [[2, 0.35]], fm: { ratio: 2, index: 1.5, decay: 0.14 }, a: 0.002, d: 0.55, s: 0, r: 0.1, vol: 0.2, space: 'room' },
  pluck: { osc: 'sawtooth', lp: { hz: 2.2, track: true, env: 5, decay: 0.12, q: 1.2 }, a: 0.002, d: 0.26, s: 0, r: 0.05, vol: 0.2, space: 'room' },
  harp: { osc: 'triangle', partials: [[2, 0.3], [3, 0.1]], a: 0.003, d: 0.9, s: 0, r: 0.2, vol: 0.24, space: 'hall' },
  pizz: { osc: 'triangle', partials: [[2, 0.2]], lp: { hz: 2600 }, a: 0.002, d: 0.16, s: 0, r: 0.04, vol: 0.28, space: 'room' },
  banjo: { osc: 'pulse', duty: 0.25, lp: { hz: 3, track: true, env: 4, decay: 0.07 }, a: 0.001, d: 0.3, s: 0, r: 0.05, vol: 0.17, space: 'room' },
  clav: { osc: 'pulse', duty: 0.125, lp: { hz: 4, track: true, env: 3, decay: 0.05, q: 2 }, a: 0.001, d: 0.15, s: 0, r: 0.03, vol: 0.18 },
  brass: { osc: 'sawtooth', detune: 9, lp: { hz: 2.5, track: true, env: 2.2, decay: 0.18 }, a: 0.03, d: 0.2, s: 0.75, r: 0.09, vol: 0.14, space: 'room' },
  strings: { osc: 'sawtooth', detune: 13, lp: { hz: 2300 }, vibrato: 0.003, a: 0.11, d: 0.3, s: 0.8, r: 0.3, vol: 0.13, space: 'hall' },
  organ: { osc: 'sine', partials: [[2, 0.5], [3, 0.3], [4, 0.18]], a: 0.008, d: 0.1, s: 0.9, r: 0.06, vol: 0.13, space: 'room' },
  flute: { osc: 'triangle', vibrato: 0.006, a: 0.04, d: 0.15, s: 0.85, r: 0.08, vol: 0.24, space: 'room' },
  saw: { osc: 'sawtooth', detune: 19, lp: { hz: 5, track: true, env: 1.5, decay: 0.2 }, a: 0.004, d: 0.3, s: 0.45, r: 0.12, vol: 0.14, space: 'echo' },
  sub: { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 480 }, a: 0.004, d: 0.3, s: 0.6, r: 0.08, vol: 0.24 },
};
const WORLD_COLOUR: Record<string, InstrumentId> = { map: 'celesta', meadow: 'glock', woods: 'flute', canyon: 'banjo', peaks: 'celesta', boss: 'brass' };
const BASS_STEP: Record<string, number> = { R: 0, '3': 2, '5': 4, '7': 6, '8': 7 };

interface StereoBuf { left: Float64Array; right: Float64Array; sampleRate: number; }
interface BiquadCoeffs { b0: number; b1: number; b2: number; a1: number; a2: number; }

const createBuf = (seconds: number): StereoBuf => {
  const len = Math.max(1, Math.ceil(seconds * SR));
  return { left: new Float64Array(len), right: new Float64Array(len), sampleRate: SR };
};

const GB_WAVE_TABLE = [0, 2, 4, 6, 8, 10, 12, 14, 15, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0, 1, 1, 0, 0, 0, 0].map(v => v / 7.5 - 1);
const makeLfsr = (short: boolean): Float32Array => {
  const data = new Float32Array(SR);
  let lfsr = 0x7fff, out = 1;
  for (let i = 0; i < SR; i++) {
    if (i % 4 === 0) {
      const bit = (lfsr ^ (lfsr >> 1)) & 1;
      lfsr = (lfsr >> 1) | (bit << 14);
      if (short) lfsr = (lfsr & ~(1 << 6)) | (bit << 6);
      out = lfsr & 1 ? 1 : -1;
    }
    data[i] = out;
  }
  return data;
};
const NOISE_LONG = makeLfsr(false);
const NOISE_SHORT = makeLfsr(true);

const evalOsc = (kind: Patch['osc'], phase: number, freq: number, duty: Duty = 0.5): number => {
  const p = phase - Math.floor(phase);
  if (kind === 'sine') return Math.sin(2 * Math.PI * p);
  if (kind === 'triangle') return 1 - 4 * Math.abs(p - 0.5);
  if (kind === 'wave') {
    const idx = p * GB_WAVE_TABLE.length, i0 = Math.floor(idx) % GB_WAVE_TABLE.length, f = idx - Math.floor(idx);
    return GB_WAVE_TABLE[i0] * (1 - f) + GB_WAVE_TABLE[(i0 + 1) % GB_WAVE_TABLE.length] * f;
  }
  const nyq = Math.max(1, Math.floor((SR * 0.42) / Math.max(20, freq)));
  if (kind === 'sawtooth') {
    let sum = 0;
    for (let h = 1; h <= Math.min(20, nyq); h++) sum += Math.sin(2 * Math.PI * h * p) / h;
    return (2 / Math.PI) * sum;
  }
  const d = kind === 'square' ? 0.5 : duty;
  let sum = 0;
  for (let h = 1; h <= Math.min(24, nyq); h++) sum += ((2 / (h * Math.PI)) * Math.sin(h * Math.PI * d)) * Math.cos(2 * Math.PI * h * (p - d / 2));
  return sum;
};

const calcBiquad = (type: 'lowpass' | 'highpass' | 'bandpass' | 'peaking', freq: number, q = 0.707, gainDb = 0): BiquadCoeffs => {
  const w0 = (2 * Math.PI * Math.max(20, Math.min(SR * 0.46, freq))) / SR;
  const cos = Math.cos(w0), alpha = Math.sin(w0) / (2 * Math.max(0.1, q));
  let b0 = 1, b1 = -2 * cos, b2 = 1, a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
  if (type === 'lowpass') { b0 = b2 = (1 - cos) / 2; b1 = 1 - cos; }
  else if (type === 'highpass') { b0 = b2 = (1 + cos) / 2; b1 = -(1 + cos); }
  else if (type === 'bandpass') { b0 = alpha; b1 = 0; b2 = -alpha; }
  else { const A = Math.pow(10, gainDb / 40); b0 = 1 + alpha * A; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a2 = 1 - alpha / A; }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
};

const panGains = (pan = 0): [number, number] => {
  const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};

const renderTone = (buf: StereoBuf, o: { voice: 'pulse1' | 'pulse2' | 'wave'; freq: number; at: number; dur: number; vol?: number; duty?: Duty; vibrato?: number; pan?: number; decay?: number }) => {
  const freq = Math.min(o.freq, MAX_OSC_FREQ_HZ);
  if (!Number.isFinite(freq) || freq <= 0) return;
  const start = Math.max(0, Math.floor(o.at * SR)), len = Math.max(1, Math.floor(o.dur * SR)), end = Math.min(buf.left.length, start + len);
  const v = (o.vol ?? 0.5) * (o.voice === 'wave' ? 0.9 : 0.35), decay = o.decay ?? 0.35, [gL, gR] = panGains(o.pan);
  const kind: Patch['osc'] = o.voice === 'wave' ? 'wave' : 'pulse', duty = o.duty ?? 0.5;
  const atkLen = Math.max(1, Math.floor(0.005 * SR)), holdEnd = Math.max(atkLen + 1, Math.floor(len * 0.85));
  let phase = 0;
  for (let i = start; i < end; i++) {
    const n = i - start, t = n / SR;
    const env = n < atkLen ? (n / atkLen) * v : n < holdEnd ? v * (1 - decay * ((n - atkLen) / (holdEnd - atkLen))) : v * (1 - decay) * (1 - (n - holdEnd) / Math.max(1, len - holdEnd));
    const curFreq = o.vibrato && t > Math.min(0.12, o.dur / 2) ? freq * (1 + o.vibrato * Math.sin(2 * Math.PI * 5.5 * t)) : freq;
    phase += curFreq / SR;
    const s = evalOsc(kind, phase, curFreq, duty) * env;
    buf.left[i] += s * gL; buf.right[i] += s * gR;
  }
};

const renderPatch = (buf: StereoBuf, p: Patch, o: { freq: number; at: number; dur: number; vol?: number; pan?: number; slideTo?: number }) => {
  const freq = Math.min(o.freq, MAX_OSC_FREQ_HZ);
  if (!Number.isFinite(freq) || freq <= 0) return;
  const plucked = p.s === 0, hold = plucked ? Math.min(p.d, Math.max(0.08, o.dur)) : Math.max(p.a, o.dur);
  const start = Math.max(0, Math.floor(o.at * SR)), end = Math.min(buf.left.length, start + Math.max(1, Math.floor((hold + (plucked ? hold * 0.8 : p.r) + 0.03) * SR)));
  const peak = Math.max(0.0001, (o.vol ?? 1) * p.vol), [gL, gR] = panGains(o.pan);
  const preGain = p.detune ? 0.7 : 1, detuneRatio = p.detune ? Math.pow(2, p.detune / 1200) : 1;

  let fmModFreq = 0, fmIndex = 0;
  if (p.fm) {
    const mf = freq * p.fm.ratio, nyqHard = SR * 0.42, nyqStart = SR * 0.2, nyqKnee = SR * 0.35;
    if (mf < nyqHard) {
      const sc = mf >= nyqKnee ? Math.max(0, ((nyqHard - mf) / Math.max(1, nyqHard - nyqKnee)) * 0.15) : mf > nyqStart ? 1 - 0.85 * ((mf - nyqStart) / Math.max(1, nyqKnee - nyqStart)) : 1;
      fmIndex = p.fm.index * sc; fmModFreq = mf;
    }
  }
  const partials = (p.partials ?? []).filter(([r]) => freq * r < Math.min(9000, SR * 0.42));
  const partialPhases = partials.map(() => 0);
  const lpBase = p.lp ? Math.max(120, Math.min(16000, p.lp.track ? p.lp.hz * freq : p.lp.hz)) : 16000;
  let lpCoeffs = p.lp ? calcBiquad('lowpass', lpBase, p.lp.q ?? 0.7) : null;
  let phase = 0, phase2 = 0, modPhase = 0, lpZ1 = 0, lpZ2 = 0, lpX1 = 0, lpX2 = 0, env = 0.0001, curFmIdx = fmIndex;
  const atkStep = peak / Math.max(1, p.a * SR);
  const decAlpha = 1 - Math.exp(-1 / Math.max(1, Math.max(0.005, (plucked ? hold : p.d) / 3.5) * SR));
  const relAlpha = 1 - Math.exp(-1 / Math.max(1, Math.max(0.005, p.r / 4) * SR));
  const fmAlpha = p.fm ? 1 - Math.exp(-1 / Math.max(1, Math.max(0.01, p.fm.decay / 3) * SR)) : 0;

  for (let i = start; i < end; i++) {
    const n = i - start, t = n / SR;
    env = t < p.a ? Math.min(peak, env + atkStep) : plucked ? env + (0.0001 - env) * decAlpha : t < hold ? env + (peak * p.s - env) * decAlpha : env + (0.0001 - env) * relAlpha;
    let f = o.slideTo ? freq * Math.pow(Math.min(MAX_OSC_FREQ_HZ, Math.max(20, o.slideTo)) / freq, Math.min(1, t / Math.max(0.02, o.dur))) : freq;
    if (p.vibrato) f += freq * p.vibrato * Math.sin(2 * Math.PI * 5.2 * t);
    let instFreq = f;
    if (fmModFreq > 0 && curFmIdx > 0.001) {
      modPhase += (f * (p.fm?.ratio ?? 1)) / SR;
      instFreq += f * curFmIdx * Math.sin(2 * Math.PI * modPhase);
      curFmIdx += (fmIndex * 0.08 - curFmIdx) * fmAlpha;
    }
    phase += Math.max(10, instFreq) / SR;
    let s = evalOsc(p.osc, phase, f, p.duty);
    if (p.detune) { phase2 += (f * detuneRatio) / SR; s += evalOsc(p.osc, phase2, f * detuneRatio, p.duty); }
    for (let k = 0; k < partials.length; k++) { partialPhases[k] += (f * partials[k][0]) / SR; s += Math.sin(2 * Math.PI * partialPhases[k]) * partials[k][1]; }
    s *= preGain;
    if (p.lp && lpCoeffs) {
      if (p.lp.env && n % 32 === 0) lpCoeffs = calcBiquad('lowpass', Math.min(16000, lpBase * (1 + p.lp.env * Math.exp(-t / Math.max(0.01, (p.lp.decay ?? p.d) / 3)))), p.lp.q ?? 0.7);
      const y = lpCoeffs.b0 * s + lpCoeffs.b1 * lpX1 + lpCoeffs.b2 * lpX2 - lpCoeffs.a1 * lpZ1 - lpCoeffs.a2 * lpZ2;
      lpX2 = lpX1; lpX1 = s; lpZ2 = lpZ1; lpZ1 = y; s = y;
    }
    buf.left[i] += s * env * gL; buf.right[i] += s * env * gR;
  }
};

const renderNoise = (buf: StereoBuf, o: { at: number; dur: number; vol?: number; short?: boolean; pan?: number; filter?: number; sweepTo?: number; type?: 'bandpass' | 'highpass' | 'lowpass'; attack?: number }) => {
  const src = o.short ? NOISE_SHORT : NOISE_LONG, start = Math.max(0, Math.floor(o.at * SR)), len = Math.max(1, Math.floor(o.dur * SR)), end = Math.min(buf.left.length, start + len);
  const v = (o.vol ?? 0.4) * 0.5, [gL, gR] = panGains(o.pan), startHz = o.filter ?? 3000, endHz = o.sweepTo ?? startHz, fType = o.type ?? 'bandpass';
  let coeffs = calcBiquad(fType, startHz, 0.7), x1 = 0, x2 = 0, z1 = 0, z2 = 0;
  for (let i = start; i < end; i++) {
    const n = i - start, frac = n / Math.max(1, len);
    if (o.sweepTo && n % 32 === 0) coeffs = calcBiquad(fType, startHz * Math.pow(Math.max(40, endHz) / Math.max(40, startHz), frac), 0.7);
    const raw = src[(i + 7919) % src.length];
    const y = coeffs.b0 * raw + coeffs.b1 * x1 + coeffs.b2 * x2 - coeffs.a1 * z1 - coeffs.a2 * z2;
    x2 = x1; x1 = raw; z2 = z1; z1 = y;
    const atkFrac = o.attack ? Math.min(0.95, o.attack / Math.max(0.01, o.dur)) : 0;
    const env = o.attack ? (frac < atkFrac ? v * Math.pow(frac / Math.max(0.001, atkFrac), 1.4) : v * Math.exp(-(frac - atkFrac) * 12)) : v * Math.pow(0.001, frac);
    buf.left[i] += y * env * gL; buf.right[i] += y * env * gR;
  }
};

const WARM_BASS: Patch = { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 520 }, a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
const SINE: Patch = { osc: 'sine', a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };

const renderDrum = (b: StereoBuf, id: string, at: number, v = 1, pan = 0) => {
  const wb = (d: number, freq: number, slideTo: number, dur: number, vol: number) => renderPatch(b, { ...WARM_BASS, d }, { freq, slideTo, at, dur, vol: vol * v, pan });
  const sn = (d: number, freq: number, dur: number, vol: number, extra?: Partial<Patch> & { slideTo?: number }) => renderPatch(b, { ...SINE, d, ...(extra?.fm ? { fm: extra.fm } : {}) }, { freq, slideTo: extra?.slideTo, at, dur, vol: vol * v, pan });
  const ns = (dur: number, vol: number, filter: number, extra?: { at?: number; short?: boolean; type?: 'bandpass' | 'highpass' | 'lowpass' }) => renderNoise(b, { at: extra?.at ?? at, dur, vol: vol * v, filter, short: extra?.short, type: extra?.type, pan });
  const kits: Record<string, () => void> = {
    kick: () => { wb(0.16, 155, 44, 0.11, 0.85); ns(0.02, 0.3, 3500); },
    snare: () => { ns(0.13, 0.62, 2400); sn(0.07, 210, 0.05, 0.3, { slideTo: 150 }); },
    hat: () => ns(0.035, 0.26, 8500, { short: true, type: 'highpass' }),
    openHat: () => ns(0.16, 0.24, 7500, { short: true, type: 'highpass' }),
    clap: () => [0, 0.011, 0.023].forEach(dt => ns(dt === 0.023 ? 0.14 : 0.02, 0.5, 1500, { at: at + dt })),
    rim: () => { sn(0.03, 1700, 0.02, 0.4); ns(0.02, 0.3, 4200); },
    tick: () => sn(0.022, 2100, 0.015, 0.34),
    crash: () => ns(0.9, 0.44, 5200, { short: true, type: 'highpass' }),
    timpani: () => { wb(0.55, 98, 82, 0.38, 0.8); ns(0.06, 0.3, 700); },
    taiko: () => { wb(0.32, 120, 58, 0.22, 0.9); ns(0.09, 0.5, 900, { type: 'lowpass' }); },
    tom: () => sn(0.2, 190, 0.14, 0.6, { slideTo: 110 }),
    thud: () => { wb(0.24, 90, 38, 0.17, 0.9); ns(0.1, 0.4, 420, { type: 'lowpass' }); },
    woodblock: () => sn(0.05, 1150, 0.04, 0.5, { fm: { ratio: 2.4, index: 1.2, decay: 0.02 } }),
    woodblockLo: () => sn(0.06, 760, 0.04, 0.5, { fm: { ratio: 2.4, index: 1.2, decay: 0.02 } }),
    tamb: () => { ns(0.09, 0.24, 9000, { short: true, type: 'highpass' }); ns(0.05, 0.14, 10000, { at: at + 0.03, short: true, type: 'highpass' }); },
    anvil: () => sn(0.4, 980, 0.2, 0.3, { fm: { ratio: 5.1, index: 3, decay: 0.2 } }),
    subDrop: () => wb(0.7, 110, 30, 0.5, 0.85),
  };
  kits[id]?.();
};

const applyBiquadStereo = (buf: StereoBuf, c: BiquadCoeffs) => {
  for (const ch of [buf.left, buf.right]) {
    let x1 = 0, x2 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i], y = c.b0 * x + c.b1 * x1 + c.b2 * x2 - c.a1 * z1 - c.a2 * z2;
      x2 = x1; x1 = x; z2 = z1; z1 = y; ch[i] = y;
    }
  }
};

const masterBuffer = (buf: StereoBuf, targetPeak = SOFT_CLIP_CEILING * 0.92, reverbWet = 0.14) => {
  if (reverbWet > 0) {
    const n = buf.left.length;
    for (const [ch, delays] of [[buf.left, [1553, 2111, 2797, 3541]], [buf.right, [1601, 2161, 2851, 3607]]] as const) {
      const wet = new Float64Array(n);
      for (const d of delays) {
        const line = new Float64Array(d);
        let idx = 0, lp = 0;
        for (let i = 0; i < n; i++) { const y = line[idx]; lp = lp * 0.45 + y * 0.55; line[idx] = ch[i] + lp * 0.48; idx = (idx + 1) % d; wet[i] += y * 0.25; }
      }
      for (let i = 0; i < n; i++) ch[i] += wet[i] * reverbWet;
    }
  }
  applyBiquadStereo(buf, calcBiquad('highpass', MASTER_BUS.hpfHz, MASTER_BUS.hpfQ));
  applyBiquadStereo(buf, calcBiquad('peaking', MASTER_BUS.presenceHz, MASTER_BUS.presenceQ, MASTER_BUS.presenceGainDb));
  applyBiquadStereo(buf, calcBiquad('lowpass', MASTER_BUS.lpfHz, 0.707));

  const threshLin = Math.pow(10, MASTER_BUS.limiterThreshold / 20), atk = Math.exp(-1 / (MASTER_BUS.limiterAttack * SR)), rel = Math.exp(-1 / (MASTER_BUS.limiterRelease * SR));
  const invRatio = 1 / MASTER_BUS.limiterRatio, drive = MASTER_BUS.softClipDrive, normTanh = Math.tanh(drive);
  let env = 0, maxAbs = 0;
  for (let i = 0; i < buf.left.length; i++) {
    const l = buf.left[i] * MASTER_BUS.gain, r = buf.right[i] * MASTER_BUS.gain, mag = Math.max(Math.abs(l), Math.abs(r));
    env = mag > env ? atk * env + (1 - atk) * mag : rel * env + (1 - rel) * mag;
    const gr = env > threshLin ? Math.pow(10, (20 * Math.log10(env / threshLin) * (invRatio - 1)) / 20) : 1;
    buf.left[i] = (Math.tanh(drive * l * gr) / normTanh) * SOFT_CLIP_CEILING;
    buf.right[i] = (Math.tanh(drive * r * gr) / normTanh) * SOFT_CLIP_CEILING;
    maxAbs = Math.max(maxAbs, Math.abs(buf.left[i]), Math.abs(buf.right[i]));
  }
  if (maxAbs > 1e-5) {
    const sc = targetPeak / maxAbs;
    for (let i = 0; i < buf.left.length; i++) { buf.left[i] *= sc; buf.right[i] *= sc; }
  }
};

const renderArrangementLoop = (name: string, a: Arrangement): StereoBuf => {
  const bars = a.useB ? 16 : 8, sd = 60 / a.bpm / 4, loopSecs = bars * 16 * sd, loopSamples = Math.round(loopSecs * SR);
  const raw = createBuf(loopSecs + 1.8), { mode, key } = worldTone(name), colourInst = WORLD_COLOUR[name] ?? 'glock';
  const f = (deg: number, oct: number) => foldFreq(degreeToFreq(mode, key, deg, oct), 2600);

  for (let step = 0; step < bars * 16; step++) {
    const bar = Math.floor(step / 16), s16 = step % 16, t = step * sd, root = chordRoot(mode, bar);
    const section = a.useB && bar % 16 >= 8 ? THEME_B : THEME, idx = (bar % 8) * 16 + s16, tok = section[idx];
    const lead = tok && tok !== '-' && tok !== '.' ? parseNote(tok) : null;
    if (lead) {
      let len = 1; while (section[idx + len] === '-' && s16 + len < 16) len++;
      const dur = sd * len * 0.95, freq = f(lead.degree, lead.octave + a.leadOctave / 12);
      renderTone(raw, { voice: 'pulse1', freq, at: t, dur, vol: a.leadVol, duty: a.leadDuty, vibrato: len > 2 ? a.leadVibrato : 0 });
      renderPatch(raw, INSTRUMENTS[colourInst], { freq: foldFreq(freq * (name === 'boss' ? 0.5 : freq > 1300 ? 1 : 2), 2600), at: t, dur, vol: 0.32, pan: 0.15 });
    }
    const b = a.bass[s16];
    if (b && b !== '-' && b !== '.') {
      let len = 1; while (a.bass[s16 + len] === '-') len++;
      const freq = f(root + (BASS_STEP[b] ?? 0), a.bassOctave);
      renderTone(raw, { voice: 'wave', freq, at: t, dur: sd * len * 0.9, vol: 0.55, decay: 0.5 });
      if (b === 'R') renderPatch(raw, INSTRUMENTS.sub, { freq: freq / (freq > 90 ? 2 : 1), at: t, dur: sd * 1.5, vol: 0.35 });
    }
    if (a.arp && s16 % 2 === 0) renderTone(raw, { voice: 'pulse2', freq: f(root + [0, 2, 4, 7][(s16 / 2) % 4], 4), at: t, dur: sd * 0.8, vol: 0.16, duty: a.arpDuty, decay: 0.8, pan: s16 % 4 === 0 ? -0.25 : 0.25 });
    if (s16 === 0) [0, 2, 4].forEach(d => renderPatch(raw, INSTRUMENTS.strings, { freq: f(root + d, 3), at: t, dur: sd * 15.5, vol: name === 'map' ? 0.45 : 0.55, pan: d === 2 ? 0.25 : d === 4 ? -0.25 : 0 }));
    const d = a.drums[s16];
    if (d === 'k') renderDrum(raw, 'kick', t, 0.9);
    else if (d === 's') renderDrum(raw, 'snare', t, 0.8);
    else if (d === 'h') renderDrum(raw, 'hat', t, 0.85, 0.18);
    else if (d === 'o') renderDrum(raw, 'openHat', t, 0.85, -0.18);
    if (bar % 4 === 3 && s16 >= 12) renderDrum(raw, 'tom', t, 0.45 + (s16 - 12) * 0.08, (s16 - 13.5) * 0.25);
  }
  const looped: StereoBuf = { left: new Float64Array(loopSamples), right: new Float64Array(loopSamples), sampleRate: SR };
  for (let i = 0; i < raw.left.length; i++) { const j = i % loopSamples; looped.left[j] += raw.left[i]; looped.right[j] += raw.right[i]; }
  masterBuffer(looped, 0.78, 0.14);
  return looped;
};

// ─── Curated Native SFX Cue Bank ─────────────────────────────────────────────
const note = (b: StereoBuf, inst: string, deg: number, oct: number, at: number, dur: number, vol: number, o: { mode?: ModeName; key?: number; pan?: number; fold?: boolean; mult?: number; slideTo?: number } = {}) => {
  const rawF = degreeToFreq(o.mode ?? 'ionian', o.key ?? 0, deg, oct) * (o.mult ?? 1);
  renderPatch(b, INSTRUMENTS[inst], { freq: o.fold ? foldFreq(rawF, 2600) : rawF, at, dur, vol, pan: o.pan, slideTo: o.slideTo });
};
const cue = (sec: number, fn: (b: StereoBuf) => void) => () => { const b = createBuf(sec); fn(b); return b; };
const SEMI = Math.pow(2, 1 / 12);

const CUE_BUILDERS: Record<string, () => StereoBuf> = {
  'select-1': cue(0.22, b => { note(b, 'kalimba', 0, 5, 0, 0.18, 0.9); renderDrum(b, 'tick', 0, 0.25); }),
  'select-2': cue(0.22, b => { note(b, 'kalimba', 2, 5, 0, 0.18, 0.9); renderDrum(b, 'tick', 0, 0.25); }),
  'select-3': cue(0.24, b => { note(b, 'kalimba', 4, 5, 0, 0.2, 0.95); renderDrum(b, 'tick', 0, 0.28); }),
  deselect: cue(0.18, b => note(b, 'kalimba', 0, 4, 0, 0.14, 0.7)),
  'payout-0': cue(0.6, b => { strum(0).forEach((d, i) => note(b, 'harp', d, 4, i * 0.025, 0.4, 0.75)); note(b, 'bell', 0, 5, 0, 0.45, 0.9, { fold: true }); renderDrum(b, 'kick', 0, 0.55); }),
  'payout-1': cue(0.75, b => { strum(0).forEach((d, i) => note(b, 'harp', d, 4, i * 0.022, 0.45, 0.8)); note(b, 'bell', ladderDegree('ionian', 2), 5, 0, 0.55, 1, { fold: true }); [0, 4].forEach(d => note(b, 'brass', d, 3, 0, 0.22, 0.8)); renderDrum(b, 'kick', 0, 0.75); }),
  'payout-2': cue(0.95, b => { strum(0).forEach((d, i) => note(b, 'harp', d, 4, i * 0.02, 0.5, 0.85)); note(b, 'bell', ladderDegree('ionian', 4), 5, 0, 0.65, 1.05, { fold: true }); note(b, 'glock', ladderDegree('ionian', 6), 5, 0.05, 0.35, 0.75, { fold: true, pan: 0.3 }); [0, 4, 7].forEach(d => note(b, 'brass', d, 3, 0, 0.32, 0.85)); renderDrum(b, 'kick', 0, 0.9); renderDrum(b, 'subDrop', 0, 0.75); renderDrum(b, 'crash', 0, 0.55); }),
  'payout-3': cue(1.3, b => { [0, 2, 4, 7].forEach(d => { note(b, 'brass', d, 3, 0, 0.55, 0.8); note(b, 'strings', d, 4, 0, 0.75, 0.8); }); for (let i = 0; i < 6; i++) note(b, 'glock', ladderDegree('ionian', 3 + i), 6, 0.06 + i * 0.045, 0.3, 0.7, { fold: true, pan: i % 2 ? 0.5 : -0.5 }); renderDrum(b, 'kick', 0, 1); renderDrum(b, 'subDrop', 0, 0.95); renderDrum(b, 'crash', 0, 0.7); }),
  'parry-warn': cue(0.42, b => { renderDrum(b, 'rim', 0, 0.8); note(b, 'steel', 7, 5, 0, 0.16, 0.8); note(b, 'bell', 7, 6, 0.06, 0.25, 0.65, { fold: true }); }),
  parry: cue(0.6, b => { renderDrum(b, 'anvil', 0, 0.9); note(b, 'steel', 4, 5, 0, 0.24, 0.95); note(b, 'bell', 7, 5, 0.055, 0.45, 0.95); }),
  'perfect-parry': cue(0.95, b => { renderDrum(b, 'anvil', 0, 1); renderDrum(b, 'crash', 0, 0.72); note(b, 'bell', 7, 6, 0, 0.75, 1, { fold: true }); note(b, 'bell', 11, 6, 0.06, 0.65, 0.9, { fold: true }); [0, 4, 7].forEach(d => note(b, 'brass', d, 4, 0.1, 0.45, 0.85)); }),
  hurt: cue(0.5, b => { renderDrum(b, 'thud', 0, 1); note(b, 'brass', 0, 2, 0, 0.32, 0.95, { mode: 'aeolian' }); note(b, 'brass', 0, 2, 0, 0.32, 0.95, { mode: 'aeolian', mult: SEMI }); }),
  'foe-strike': cue(0.65, b => { renderDrum(b, 'timpani', 0, 1); renderDrum(b, 'thud', 0.05, 0.95); note(b, 'brass', 0, 2, 0, 0.34, 0.95, { mode: 'aeolian' }); note(b, 'brass', 0, 2, 0, 0.34, 0.9, { mode: 'aeolian', mult: SEMI }); }),
  mistake: cue(0.32, b => { note(b, 'clav', 0, 3, 0, 0.15, 0.95); note(b, 'clav', 0, 3, 0, 0.15, 0.95, { mult: SEMI }); renderDrum(b, 'rim', 0, 0.8); }),
  sour: cue(0.4, b => { note(b, 'pizz', 2, 4, 0, 0.18, 0.9, { mult: 1 / SEMI }); note(b, 'pizz', 0, 4, 0.1, 0.22, 0.9); renderDrum(b, 'rim', 0, 0.5); }),
  blast: cue(0.65, b => { renderDrum(b, 'kick', 0, 1); renderDrum(b, 'timpani', 0, 0.85); renderNoise(b, { at: 0, dur: 0.42, vol: 0.72, filter: 1800, sweepTo: 120 }); note(b, 'brass', 0, 2, 0, 0.28, 0.9); }),
  laser: cue(0.35, b => { note(b, 'saw', 7, 5, 0, 0.24, 1.2, { slideTo: degreeToFreq('ionian', 0, 0, 3) }); renderNoise(b, { at: 0, dur: 0.12, vol: 0.25, short: true, filter: 7000 }); }),
  ricochet: cue(0.45, b => [7, 4, 9].forEach((d, i) => note(b, 'steel', d, 5, i * 0.06, 0.24, 0.9, { fold: true, pan: [-0.6, 0.6, -0.25][i] }))),
  heal: cue(0.8, b => [0, 2, 4, 7, 9].forEach((d, i) => note(b, 'harp', d, 4, i * 0.055, 0.55, 0.9, { fold: true, pan: i % 2 ? 0.35 : -0.35 }))),
  coins: cue(0.42, b => [0, 1, 2].forEach(i => note(b, 'glock', ladderDegree('ionian', 4 + i), 6, i * 0.055, 0.22, 0.85, { fold: true, pan: i % 2 ? 0.4 : -0.4 }))),
  register: cue(0.85, b => { renderDrum(b, 'tick', 0, 0.95); renderDrum(b, 'anvil', 0.05, 0.5); note(b, 'bell', 4, 6, 0.05, 0.45, 0.9, { fold: true }); note(b, 'bell', 7, 6, 0.11, 0.65, 0.95, { fold: true }); }),
  rainbow: cue(0.95, b => { for (let i = 0; i < 8; i++) note(b, 'glock', i, 5, i * 0.032, 0.3, 0.72, { mode: 'lydian', fold: true, pan: -0.7 + (i / 7) * 1.4 }); [0, 2, 4, 7].forEach(d => note(b, 'strings', d, 4, 0.2, 0.55, 0.75, { mode: 'lydian' })); }),
  'level-up': cue(1.2, b => { [0, 2, 4, 7].forEach((d, i) => { note(b, 'brass', d, 4, i * 0.1, 0.18, 0.95); note(b, 'bell', d, 5, i * 0.1, 0.42, 0.7, { fold: true }); }); [7, 9, 11].forEach(d => note(b, 'brass', d, 4, 0.42, 0.58, 0.85)); renderDrum(b, 'crash', 0.42, 0.65); }),
  'weapon-get': cue(0.7, b => { [0, 2, 4, 7].forEach((d, i) => note(b, 'celesta', d, 5, i * 0.06, 0.38, 0.9, { fold: true, pan: i % 2 ? 0.35 : -0.35 })); renderDrum(b, 'tamb', 0.24, 0.75); }),
  evolve: cue(1.4, b => { for (let i = 0; i < 4; i++) renderDrum(b, 'snare', i * 0.055, 0.4 + i * 0.14); renderDrum(b, 'crash', 0.24, 0.85); renderDrum(b, 'subDrop', 0.24, 0.8); [0, 2, 4, 7, 9].forEach((d, i) => { const dur = i === 4 ? 0.6 : 0.15; note(b, 'saw', d, 4, 0.24 + i * 0.1, dur, 0.95, { mode: 'lydian', key: 2, fold: true, pan: i % 2 ? 0.3 : -0.3 }); note(b, 'brass', d, 4, 0.24 + i * 0.1, dur, 0.7, { mode: 'lydian', key: 2, fold: true }); }); }),
  'star-1': cue(0.75, b => { renderDrum(b, 'taiko', 0, 0.75); renderDrum(b, 'woodblock', 0, 0.65); note(b, 'bell', 0, 6, 0, 0.65, 1, { fold: true }); note(b, 'brass', 0, 4, 0, 0.32, 0.85); }),
  'star-2': cue(0.85, b => { renderDrum(b, 'taiko', 0, 0.85); renderDrum(b, 'thud', 0, 0.75); note(b, 'bell', 2, 6, 0, 0.7, 1, { fold: true }); note(b, 'brass', 2, 4, 0, 0.35, 0.85); [2, 4, 7].forEach((d, i) => note(b, 'celesta', d, 6, 0.04 + i * 0.05, 0.32, 0.65, { fold: true })); }),
  'star-3': cue(1.45, b => { renderDrum(b, 'taiko', 0, 0.95); renderDrum(b, 'subDrop', 0, 0.9); renderDrum(b, 'crash', 0, 0.75); note(b, 'bell', 7, 6, 0.02, 1.1, 1, { fold: true }); [0, 2, 4, 7].forEach(d => { note(b, 'brass', d, 4, 0, 0.75, 0.8); note(b, 'strings', d, 4, 0.02, 1.1, 0.9); }); }),
  'rank-seal': cue(0.6, b => { renderDrum(b, 'woodblockLo', 0, 0.85); renderDrum(b, 'thud', 0, 0.72); note(b, 'bell', 7, 5, 0.01, 0.5, 0.8); }),
  'foe-defeated': cue(1.1, b => { renderDrum(b, 'crash', 0, 0.85); renderDrum(b, 'timpani', 0, 1); [4, 6, 8].forEach(d => note(b, 'brass', d, 3, 0, 0.2, 0.9)); [0, 2, 4, 7].forEach(d => note(b, 'brass', d, 3, 0.24, 0.65, 0.9)); }),
  'slow-mo-defeat': cue(1.1, b => { renderPatch(b, { ...WARM_BASS, d: 0.9 }, { freq: 122, slideTo: 26, at: 0, dur: 0.8, vol: 1 }); renderDrum(b, 'taiko', 0, 1); renderDrum(b, 'anvil', 0, 0.75); renderNoise(b, { at: 0, dur: 0.65, vol: 0.5, filter: 5600, sweepTo: 180 }); const bf = foldFreq(degreeToFreq('ionian', 0, 7, 5), 2600); renderPatch(b, INSTRUMENTS.bell, { freq: bf, slideTo: bf * 0.84, at: 0, dur: 0.65, vol: 0.9 }); }),
  victory: cue(1.65, b => { renderDrum(b, 'crash', 0, 0.85); renderDrum(b, 'timpani', 0, 1); [4, 6, 8].forEach(d => note(b, 'brass', d, 3, 0, 0.22, 0.95)); [0, 2, 4, 7].forEach(d => { note(b, 'brass', d, 3, 0.25, 1.05, 0.95); note(b, 'strings', d, 4, 0.25, 1.15, 0.95); }); [0, 2, 4, 7, 9, 11].forEach((d, i) => note(b, 'glock', d, 5, 0.26 + i * 0.055, 0.42, 0.75, { fold: true, pan: i % 2 ? 0.45 : -0.45 })); }),
  defeat: cue(1.45, b => { renderNoise(b, { at: 0, dur: 0.75, vol: 0.35, filter: 6000, sweepTo: 250 }); [4, 3, 2, 0].forEach((d, i) => note(b, 'brass', d, 3, i * 0.22, i === 3 ? 0.7 : 0.2, 0.95, { mode: 'aeolian' })); renderDrum(b, 'thud', 0.66, 1); }),
  'key-found': cue(0.75, b => { renderDrum(b, 'tick', 0, 0.7); renderDrum(b, 'anvil', 0.015, 0.45); [0, 4, 7, 11].forEach((d, i) => note(b, 'celesta', d, 6, i * 0.042, 0.36, 0.78, { fold: true, pan: i % 2 ? 0.35 : -0.35 })); note(b, 'bell', 7, 6, 0.09, 0.55, 0.85, { fold: true }); }),
  'friend-rescued': cue(1.35, b => { renderDrum(b, 'anvil', 0, 0.85); renderDrum(b, 'taiko', 0.015, 0.85); renderDrum(b, 'crash', 0.04, 0.6); [0, 2, 4, 7].forEach((d, i) => { note(b, 'brass', d, 4, 0.03 + i * 0.068, i === 3 ? 0.75 : 0.2, 0.85); note(b, 'bell', d, 6, 0.03 + i * 0.068, 0.5, 0.75, { fold: true, pan: i % 2 ? 0.45 : -0.45 }); }); }),
  'sting-brass': cue(0.42, b => { [0, 4, 7].forEach((d, i) => note(b, 'brass', d, 3, i * 0.05, 0.2, 0.95)); renderDrum(b, 'timpani', 0, 0.65); }),
  'sting-bell': cue(0.45, b => [0, 2, 4, 7].forEach((d, i) => note(b, 'celesta', d, 5, i * 0.045, 0.24, 0.9, { fold: true, pan: i % 2 ? 0.3 : -0.3 }))),
  'sting-mallet': cue(0.4, b => { [0, 4, 7].forEach((d, i) => note(b, 'marimba', d, 4, i * 0.05, 0.2, 0.95)); renderDrum(b, 'woodblock', 0, 0.45); }),
  'sting-pluck': cue(0.4, b => [0, 2, 4, 7].forEach((d, i) => note(b, 'pluck', d, 4, i * 0.045, 0.18, 0.95))),
  'sting-orchestra': cue(0.5, b => [0, 2, 4].forEach((d, i) => note(b, 'organ', d, 4, i * 0.055, 0.26, 0.9))),
  'sting-wind': cue(0.42, b => [0, 2, 4].forEach((d, i) => note(b, 'flute', d, 5, i * 0.055, 0.2, 0.95))),
};

const writeStereoWav = (filePath: string, buf: StereoBuf) => {
  const frames = buf.left.length, dataLen = frames * 4, out = Buffer.alloc(44 + dataLen);
  out.write('RIFF', 0); out.writeUInt32LE(36 + dataLen, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
  out.writeUInt32LE(buf.sampleRate, 24); out.writeUInt32LE(buf.sampleRate * 4, 28);
  out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < frames; i++) {
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf.left[i])) * 32767), 44 + i * 4);
    out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf.right[i])) * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(filePath, out);
};

const hasBinary = (bin: string): boolean => { try { execFileSync('which', [bin], { stdio: 'ignore' }); return true; } catch { return false; } };
const encodeM4a = (wavPath: string, m4aPath: string, kbps: number) => {
  if (hasBinary('afconvert')) execFileSync('afconvert', ['-f', 'm4af', '-d', `aac@${SR}`, '-b', String(kbps * 1000), wavPath, m4aPath]);
  else if (hasBinary('ffmpeg')) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-c:a', 'aac', '-b:a', `${kbps}k`, '-ar', String(SR), m4aPath]);
  else throw new Error('Neither afconvert (macOS) nor ffmpeg was found to encode AAC .m4a files.');
};

const main = () => {
  fs.mkdirSync(OUT_LOOPS_DIR, { recursive: true }); fs.mkdirSync(OUT_CUES_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-native-audio-'));
  let loopBytes = 0, cueBytes = 0;
  try {
    console.log('Rendering seamless biome BGM loops...');
    for (const [name, arr] of Object.entries(ARRANGEMENTS)) {
      const buf = renderArrangementLoop(name, arr), wav = path.join(tmpDir, `loop-${name}.wav`), m4a = path.join(OUT_LOOPS_DIR, `${name}.m4a`);
      writeStereoWav(wav, buf); encodeM4a(wav, m4a, 64);
      const sz = fs.statSync(m4a).size; loopBytes += sz;
      console.log(`  loop ${name}.m4a (${(buf.left.length / SR).toFixed(1)}s, ${(sz / 1024).toFixed(1)} KB)`);
    }
    console.log('Rendering native Adventure & Summit SFX cues...');
    for (const [name, build] of Object.entries(CUE_BUILDERS)) {
      const buf = build(), wav = path.join(tmpDir, `cue-${name}.wav`), m4a = path.join(OUT_CUES_DIR, `${name}.m4a`);
      masterBuffer(buf, SOFT_CLIP_CEILING * 0.94, name.startsWith('select') || name === 'deselect' || name === 'mistake' ? 0.04 : 0.12);
      writeStereoWav(wav, buf); encodeM4a(wav, m4a, 96);
      const sz = fs.statSync(m4a).size; cueBytes += sz;
      console.log(`  cue  ${name}.m4a (${Math.round((buf.left.length / SR) * 1000)}ms, ${(sz / 1024).toFixed(1)} KB)`);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  console.log(`\nDone! Loops: ${(loopBytes / 1024).toFixed(1)} KB (${Object.keys(ARRANGEMENTS).length} files) | Cues: ${(cueBytes / 1024).toFixed(1)} KB (${Object.keys(CUE_BUILDERS).length} files) | Total: ${((loopBytes + cueBytes) / 1024).toFixed(1)} KB`);
};

main();
