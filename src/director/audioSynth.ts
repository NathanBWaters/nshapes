/** TrioEvo Director's Cut — Procedural 48 kHz 16-bit Stereo Music & Frame-Locked SFX Synthesizer. */
import { FACTORY_AUDIO_CONFIG } from '../audio/defaults';
import { SONG_PACKS } from '../audio/songPacks';
import { degreeToFreq, ladderDegree, type ModeName } from '../audio/theory';
import type { SongId, SongPack } from '../audio/types';
import { clamp, writeBinaryInDir } from './directorUtils';
import { wavBytesToDataUri, wrapPcmAsWav } from './geminiVoice';
import type { AnalyzedMove, DirectorScenePlan, DirectorStoryboard, EvaluatedCascadeBeat, MatchAnalysisDossier } from './storyboardSchema';

export const SYNTH_SAMPLE_RATE = 48_000;
export const SYNTH_CHANNELS = 2;
export const SYNTH_BITS_PER_SAMPLE = 16;

export interface VoiceActivityInterval {
  sceneId: string; startSec: number; endSec: number;
}
export interface SceneTimelineWindow {
  scene: DirectorScenePlan; sceneIndex: number; startSec: number; endSec: number; durationSec: number;
}
export interface SynthesizeAudioStemsOptions {
  sampleRate?: number; outDir?: string; outputMode?: 'dataUri' | 'filePath';
  musicVolume?: number; sfxVolume?: number; duckDb?: number;
}
export interface SynthesizedAudioStems {
  musicAudioSrc: string; sfxAudioSrc: string;
  musicWavBytes: Uint8Array; sfxWavBytes: Uint8Array;
  musicFilePath?: string; sfxFilePath?: string;
  durationSec: number; sampleRate: number;
  duckingIntervals: VoiceActivityInterval[]; sfxCueCount: number; synthMs: number;
}

// ─── Precomputed Wavetables & Stereo DSP Primitives ─────────────────────────

const TABLE_SIZE = 4096;
const TABLE_MASK = TABLE_SIZE - 1;
const SINE_TABLE = new Float32Array(TABLE_SIZE);
const TRI_TABLE = new Float32Array(TABLE_SIZE);
for (let i = 0; i < TABLE_SIZE; i++) {
  const p = i / TABLE_SIZE;
  SINE_TABLE[i] = Math.sin(p * Math.PI * 2);
  TRI_TABLE[i] = p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
}

type OscKind = 'sine' | 'triangle' | 'pulse' | 'saw' | 'fmBell';
interface ToneOpts {
  endHz?: number; duty?: number; pan?: number; att?: number; rel?: number; lp?: number; vib?: number;
}
interface ArpOpts {
  keyShift?: number; oct?: number; pan0?: number; panStep?: number; ampStep?: number;
  altPulse?: boolean; lastDur?: number; lastAmp?: number; att?: number; rel?: number; lp?: number; maxEnd?: number;
}

class SynthCanvas {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly sr: number;
  private rng: number;

  constructor(totalSec: number, sr: number, seed: number) {
    const n = Math.max(1, Math.ceil(Math.max(0.5, totalSec) * sr));
    this.left = new Float32Array(n);
    this.right = new Float32Array(n);
    this.sr = sr;
    this.rng = seed >>> 0 || 0x12345678;
  }

  private nextNoise(): number {
    let x = this.rng;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.rng = x >>> 0;
    return (this.rng / 0xffffffff) * 2 - 1;
  }

  private span(startSec: number, durSec: number): [number, number, number] {
    const s0 = Math.max(0, Math.floor(startSec * this.sr));
    const len = Math.max(1, Math.floor(durSec * this.sr));
    return [s0, Math.min(this.left.length, s0 + len), len];
  }

  tone(startSec: number, durSec: number, freqHz: number, osc: OscKind, amp: number, o: ToneOpts = {}): void {
    const [s0, s1, durSamples] = this.span(startSec, durSec);
    if (s0 >= s1 || freqHz <= 15 || amp <= 0) return;

    const { left, right, sr } = this;
    const pan = clamp(o.pan ?? 0, -1, 1);
    const gainL = amp * Math.sqrt(0.5 * (1 - pan)), gainR = amp * Math.sqrt(0.5 * (1 + pan));
    const attack = Math.max(1, Math.floor((o.att ?? 0.006) * sr));
    const release = Math.max(1, Math.floor((o.rel ?? Math.min(0.06, durSec * 0.4)) * sr));
    const relStart = durSamples - release, invSr = 1 / sr, invDur = 1 / durSamples;
    const duty = o.duty ?? 0.25, lpAlpha = o.lp ?? (osc === 'fmBell' ? 1 : 0.55);
    const freqDelta = (o.endHz ?? freqHz) - freqHz, hasGlide = Math.abs(freqDelta) > 0.5;
    const vibDepth = o.vib ?? 0, vibInc = 5.5 * TABLE_SIZE * invSr, modDecay = Math.exp(-9.5 * invSr);

    let phase = 0, modPhase = 0, vibPhase = 0, lpState = 0, modEnv = 1.45;
    for (let idx = s0; idx < s1; idx++) {
      const n = idx - s0;
      const env = n < attack ? n / attack : n > relStart ? (durSamples - n) / release : 1;
      let freq = hasGlide ? freqHz + freqDelta * (n * invDur) : freqHz;
      if (vibDepth > 0 && n > attack * 3) {
        freq *= 1 + vibDepth * SINE_TABLE[(vibPhase | 0) & TABLE_MASK];
        vibPhase += vibInc;
      }
      phase += freq * invSr;
      if (phase >= 1) phase -= phase | 0;

      let sample: number;
      if (osc === 'sine') sample = SINE_TABLE[((phase * TABLE_SIZE) | 0) & TABLE_MASK];
      else if (osc === 'triangle') sample = TRI_TABLE[((phase * TABLE_SIZE) | 0) & TABLE_MASK];
      else if (osc === 'pulse') sample = phase < duty ? 1 : -1;
      else if (osc === 'saw') sample = phase * 2 - 1;
      else {
        modPhase += freq * 2 * invSr;
        if (modPhase >= 1) modPhase -= modPhase | 0;
        const modVal = SINE_TABLE[((modPhase * TABLE_SIZE) | 0) & TABLE_MASK] * modEnv;
        modEnv *= modDecay;
        sample = SINE_TABLE[(((phase + modVal * 0.16) * TABLE_SIZE) | 0) & TABLE_MASK];
      }
      if (lpAlpha < 0.99) { lpState += lpAlpha * (sample - lpState); sample = lpState; }
      left[idx] += sample * env * gainL;
      right[idx] += sample * env * gainR;
    }
  }

  arpeggio(start: number, step: number, dur: number, degrees: readonly number[], mode: ModeName, amp: number, o: ArpOpts = {}): void {
    const lastIdx = degrees.length - 1;
    degrees.forEach((deg, idx) => {
      const t = start + idx * step;
      if (o.maxEnd !== undefined && t >= o.maxEnd) return;
      const isLast = idx === lastIdx;
      this.tone(
        t, isLast && o.lastDur ? o.lastDur : dur, degreeToFreq(mode, o.keyShift ?? 0, deg, o.oct ?? 5),
        o.altPulse && idx % 2 === 1 ? 'pulse' : 'fmBell', isLast && o.lastAmp ? o.lastAmp : amp + idx * (o.ampStep ?? 0),
        { duty: 0.25, pan: (o.pan0 ?? 0) + idx * (o.panStep ?? 0), att: o.att, rel: o.rel, lp: o.lp },
      );
    });
  }

  private pitchBody(
    start: number, dur: number, baseHz: number, pitchAmt: number, pDecay: number, eDecay: number,
    amp: number, clickAmt = 0, attSec = 0, panL = 1, panR = 1,
  ): void {
    const [s0, s1] = this.span(start, dur);
    if (s0 >= s1) return;
    const invSr = 1 / this.sr, pMul = Math.exp(-pDecay * invSr), eMul = Math.exp(-eDecay * invSr);
    const clickLen = clickAmt ? Math.floor(0.004 * this.sr) : 0;
    const attLen = attSec ? Math.max(1, Math.floor(attSec * this.sr)) : 0;
    let pEnv = pitchAmt, env = amp, phase = 0;
    for (let i = s0; i < s1; i++) {
      const n = i - s0;
      phase += (baseHz + pEnv) * invSr * TABLE_SIZE;
      pEnv *= pMul;
      const att = attLen > 0 && n < attLen ? n / attLen : 1;
      const click = clickLen > 0 && n < clickLen ? (1 - n / clickLen) * clickAmt * amp : 0;
      const v = SINE_TABLE[(phase | 0) & TABLE_MASK] * env * att + click;
      env *= eMul;
      this.left[i] += v * panL;
      this.right[i] += v * panR;
    }
  }

  private noiseFilter(
    start: number, dur: number, decay: number, hpCoeff: number, amp: number, panL: number, panR: number, bpAlpha = 0, sweep?: 'up' | 'down',
  ): void {
    const [s0, s1, len] = this.span(start, dur);
    if (s0 >= s1) return;
    const eMul = decay > 0 ? Math.exp(-decay / this.sr) : 1;
    let env = amp, prev = 0, lp = 0;
    for (let i = s0; i < s1; i++) {
      const n = this.nextNoise();
      let sig = n - prev * hpCoeff;
      prev = n;
      if (sweep) {
        const u = (i - s0) / len;
        lp += (sweep === 'up' ? 0.05 + u * 0.42 : 0.46 - u * 0.4) * (sig - lp);
        const v = lp * SINE_TABLE[((u * 0.5 * TABLE_SIZE) | 0) & TABLE_MASK] * amp;
        const pL = sweep === 'up' ? 1 - u * 0.5 : 0.5 + u * 0.5;
        this.left[i] += v * pL;
        this.right[i] += v * (1.5 - pL);
      } else {
        if (bpAlpha > 0) { lp += bpAlpha * (sig - lp); sig = lp; }
        const v = sig * env;
        env *= eMul;
        this.left[i] += v * panL;
        this.right[i] += v * panR;
      }
    }
  }

  kick = (t: number, amp = 0.44) => this.pitchBody(t, 0.15, 46, 115, 34, 17, amp, 0.4);
  subDrop = (t: number, dur = 0.42, amp = 0.56) => this.pitchBody(t, dur, 30, 92, 9.5, 5.2, amp, 0, 0.004);
  snare = (t: number, amp = 0.28) => {
    this.pitchBody(t, 0.14, 135, 85, 38, 28, 0.55 * amp, 0, 0, 0.96, 1.04);
    this.noiseFilter(t, 0.14, 19, 0.72, 0.85 * amp, 0.96, 1.04, 0.42);
  };
  hat = (t: number, open: boolean, amp = 0.14) =>
    this.noiseFilter(t, open ? 0.15 : 0.04, open ? 15 : 68, 0.88, amp, open ? 0.62 : 0.78, open ? 0.82 : 0.66);
  crash = (t: number, amp = 0.18) => this.noiseFilter(t, 0.65, 4.5, 0.82, amp, 0.75, 0.85, 0.35);
  whoosh = (t: number, dur: number, dir: 'up' | 'down', amp = 0.3) => this.noiseFilter(t, dur, 0, 0.45, amp, 1, 1, 0, dir);
  impactSlap(start: number, amp = 0.58): void {
    this.subDrop(start, 0.36, amp * 0.92);
    this.snare(start, amp * 0.72);
    this.tone(start, 0.14, 1180, 'pulse', amp * 0.35, { endHz: 320, duty: 0.125, att: 0.001, rel: 0.09, lp: 0.72 });
    this.tone(start + 0.015, 0.22, 1760, 'fmBell', amp * 0.28, { pan: 0.25, att: 0.002, rel: 0.18 });
  }
}

// ─── Timeline, Sidechain Ducking & WAV Encoding ─────────────────────────────

const countHold = (seq: ArrayLike<string>, pos: number, limit: number) => {
  let hold = 1;
  while (pos + hold < limit && seq[pos + hold] === '-') hold++;
  return hold;
};

export function computeSceneTimeline(storyboard: DirectorStoryboard): SceneTimelineWindow[] {
  const fps = storyboard.fps || 60;
  let cursor = 0;
  return storyboard.scenes.map((scene, sceneIndex) => {
    const frames = Math.max(1, Math.round(scene.durationSec * fps));
    const startSec = cursor / fps, durationSec = frames / fps;
    cursor += frames;
    return { scene, sceneIndex, startSec, endSec: startSec + durationSec, durationSec };
  });
}

export function computeVoiceIntervals(storyboard: DirectorStoryboard): VoiceActivityInterval[] {
  return computeSceneTimeline(storyboard).flatMap((w) => {
    const offset = w.scene.voiceStartOffsetSec ?? 0.15;
    const dur = w.scene.voiceDurationSec ?? Math.max(0, w.durationSec - offset - 0.35);
    return dur > 0.05 ? [{ sceneId: w.scene.id, startSec: w.startSec + offset, endSec: Math.min(w.endSec, w.startSec + offset + dur) }] : [];
  });
}

function applySidechainDucking(canvas: SynthCanvas, intervals: VoiceActivityInterval[], duckDb: number, masterGain: number): void {
  const { left, right, sr } = canvas, total = left.length, duckGain = Math.pow(10, duckDb / 20);
  const lookahead = Math.floor(0.025 * sr);
  const spans = intervals
    .map((iv) => ({ start: Math.max(0, Math.floor(iv.startSec * sr) - lookahead), end: Math.min(total, Math.ceil(iv.endSec * sr)) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const attackC = 1 - Math.exp(-1 / (0.045 * sr)), releaseC = 1 - Math.exp(-1 / (0.14 * sr));
  const fadeIn = Math.max(1, Math.floor(0.03 * sr)), fadeOut = Math.max(1, Math.floor(0.45 * sr));
  let env = 1, spanIdx = 0;
  for (let i = 0; i < total; i++) {
    while (spanIdx < spans.length && i >= spans[spanIdx].end) spanIdx++;
    const target = spanIdx < spans.length && i >= spans[spanIdx].start ? duckGain : 1;
    env += (target - env) * (target < env ? attackC : releaseC);
    const edge = i < fadeIn ? i / fadeIn : i > total - fadeOut ? Math.max(0, (total - i) / fadeOut) : 1;
    const g = env * edge * masterGain;
    left[i] *= g;
    right[i] *= g;
  }
}

function encodeStereoFloatToWav(canvas: SynthCanvas): Uint8Array {
  const { left, right, sr } = canvas;
  const pcm = new Uint8Array(left.length * 4);
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i < left.length; i++) {
    view.setInt16(i * 4, (clamp(left[i] / (1 + Math.abs(left[i]) * 0.28), -0.99, 0.99) * 32767) | 0, true);
    view.setInt16(i * 4 + 2, (clamp(right[i] / (1 + Math.abs(right[i]) * 0.28), -0.99, 0.99) * 32767) | 0, true);
  }
  return wrapPcmAsWav(pcm, sr, SYNTH_CHANNELS, SYNTH_BITS_PER_SAMPLE);
}

// ─── Music & Frame-Locked SFX Synthesizers ──────────────────────────────────

const BASS_OFFSETS: Record<string, number> = { R: 0, 3: 2, 5: 4, 7: 6, 8: 7 };

const LEGACY_ARRANGEMENT_TO_SONG: Readonly<Record<string, SongId>> = {
  boss: 'redline-interceptor',
  summit: 'velvet-guillotine',
  canyon: 'sunset-boulevard',
  peaks: 'orbital-drift',
  woods: 'orbital-drift',
  meadow: 'cloudline-drift',
};

const parseSoloStep = (ch: string | undefined): number | null => {
  if (!ch || ch === '.' || ch === '-') return null;
  const code = ch.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 101) return 10 + (code - 97);
  if (code >= 65 && code <= 69) return 10 + (code - 65);
  return null;
};

function resolveDirectorSongPack(musicArrangement?: string): SongPack {
  if (musicArrangement && musicArrangement in SONG_PACKS) {
    return SONG_PACKS[musicArrangement as SongId];
  }
  const mapped = musicArrangement ? LEGACY_ARRANGEMENT_TO_SONG[musicArrangement] : undefined;
  return SONG_PACKS[mapped ?? 'velvet-guillotine'];
}

function synthesizeMusicBuffer(dossier: MatchAnalysisDossier, storyboard: DirectorStoryboard, windows: SceneTimelineWindow[], sampleRate: number): SynthCanvas {
  const totalSec = Math.max(0.5, storyboard.totalDurationSec);
  const c = new SynthCanvas(totalSec, sampleRate, 0x7210e701);
  const pack = resolveDirectorSongPack(storyboard.musicArrangement);
  const mode: ModeName = pack.meta.mode, baseKey = pack.key;
  const stepSec = 60 / (storyboard.musicBpm || pack.meta.bpm || 110) / 4;
  const mvpVoice = dossier.weapons[0]?.id ? FACTORY_AUDIO_CONFIG.weapons[dossier.weapons[0].id] : undefined;
  const climaxWin = windows.find((w) => w.scene.kind === 'climax_ko');
  const soloVoice = pack.soloVoiceA;

  for (let step = 0; step * stepSec < totalSec; step++) {
    const t = step * stepSec;
    const inClimax = climaxWin !== undefined && t >= climaxWin.startSec && t < climaxWin.endSec;
    const keyShift = inClimax ? baseKey + 2 : baseKey;
    const bar = Math.floor(step / 16), stepInBar = step % 16;
    const chordIdx = bar % pack.chords.length;
    const rootDeg = pack.chords[chordIdx];
    const voicing = pack.voicings[chordIdx] ?? [0, 2, 4, 6];

    if (stepInBar === 0) {
      voicing.slice(0, 4).forEach((iv, i) => {
        const freq = degreeToFreq(mode, keyShift, rootDeg + iv, 3);
        const pan = i === 0 ? -0.42 : i === 1 ? 0.42 : i === 2 ? -0.18 : 0.18;
        c.tone(t, 16 * stepSec * 0.98, freq, 'saw', 0.042, { pan, att: 0.08, rel: 0.18, lp: 0.18 });
        c.tone(t, 16 * stepSec * 0.98, freq * 1.003, 'triangle', 0.055, { pan: -pan * 0.6, att: 0.06, rel: 0.16, lp: 0.24 });
      });
      if (bar === 1 || (inClimax && bar % 4 === 0)) c.crash(t, 0.14);
    }

    if (bar >= 1) {
      const phrase = inClimax ? soloVoice.climaxPhrase : soloVoice.phrases[bar % soloVoice.phrases.length];
      const degOff = parseSoloStep(phrase[stepInBar]);
      if (degOff !== null) {
        const hold = countHold(phrase, stepInBar, phrase.length);
        const freq = degreeToFreq(mode, keyShift, rootDeg + degOff, soloVoice.octave);
        const dur = hold * stepSec * 0.94;
        const amp = 0.14 * (inClimax ? 1.18 : 0.92);
        const rel = Math.min(0.1, dur * 0.35);
        c.tone(t, dur, freq, 'saw', amp, { pan: -0.14, att: 0.01, rel, lp: inClimax ? 0.44 : 0.32, vib: hold >= 3 ? 0.004 : 0 });
        c.tone(t, dur, freq * 1.004, 'triangle', amp * 0.55, { pan: 0.16, att: 0.012, rel, lp: 0.42 });
      }
    }

    const bassPat = inClimax ? pack.bassPatterns.battleB : pack.bassPatterns.battleA;
    const bassTok = bassPat[stepInBar] ?? '.';
    if (bassTok !== '.' && bassTok !== '-') {
      const freq = degreeToFreq(mode, keyShift, rootDeg + (BASS_OFFSETS[bassTok] ?? 0), pack.bassOctave);
      const dur = Math.max(stepSec * 0.85, countHold(bassPat, stepInBar, 16) * stepSec * 0.92);
      c.tone(t, dur, freq, 'triangle', 0.24, { att: 0.004, rel: 0.04, lp: 0.42 });
      c.tone(t, dur * 0.85, freq * 2, 'saw', 0.085, { att: 0.005, rel: 0.035, lp: 0.22 });
    }

    if (stepInBar % 2 === 0 && bar >= 1) {
      const deg = rootDeg + voicing[(stepInBar / 2) % voicing.length];
      const freq = degreeToFreq(mode, keyShift, deg, 4);
      c.tone(t, stepSec * 1.15, freq, 'pulse', inClimax ? 0.075 : 0.052, {
        duty: 0.25, pan: stepInBar % 4 === 0 ? -0.38 : 0.38, att: 0.004, rel: 0.05, lp: 0.34,
      });
    }

    if (mvpVoice && bar >= 2 && bar % 2 === 1) {
      const ch = mvpVoice.riff[stepInBar];
      if (ch && ch >= '0' && ch <= '9') {
        const freq = degreeToFreq(mode, keyShift, rootDeg + ch.charCodeAt(0) - 48, clamp(mvpVoice.octave, 4, 5));
        c.tone(t, stepSec * 1.2, freq, 'fmBell', 0.055, { pan: mvpVoice.pan ?? 0.3, att: 0.004, rel: 0.06 });
      }
    }

    if (bar >= 1 || stepInBar >= 12) {
      const drumPat = inClimax ? pack.drumPatterns.battleB : pack.drumPatterns.battleA;
      const d = drumPat[stepInBar] ?? '.';
      if (d === 'k') c.kick(t, inClimax ? 0.44 : 0.36);
      else if (d === 'K' || d === 'C' || d === 's' || d === 'b') c.snare(t, inClimax ? 0.28 : 0.22);
      else if (d === 'h' || d === 'o') c.hat(t, d === 'o', d === 'o' ? 0.13 : 0.11);
    }
  }
  return c;
}

function mixCascadeBeatSfx(c: SynthCanvas, t: number, beat: EvaluatedCascadeBeat, idx: number, mode: ModeName): void {
  const chime = degreeToFreq(mode, 0, ladderDegree(mode, Math.min(14, idx)), 5);
  const cues: Record<EvaluatedCascadeBeat['kind'], () => void> = {
    hit: () => { c.tone(t, 0.14, chime, 'fmBell', 0.34, { pan: -0.15 + (idx % 3) * 0.15, att: 0.002, rel: 0.1 }); c.kick(t, 0.28); },
    blast: () => { c.subDrop(t, 0.28, 0.48); c.snare(t, 0.32); },
    laser: () => c.tone(t, 0.19, 1850, 'saw', 0.3, { endHz: 260, pan: 0.22, att: 0.002, rel: 0.06, lp: 0.55 }),
    ricochet: () => c.tone(t, 0.13, chime * 1.5, 'fmBell', 0.3, { endHz: chime * 1.15, pan: idx % 2 === 0 ? -0.45 : 0.45, att: 0.001, rel: 0.09 }),
    link_burst: () => {
      c.tone(t, 0.18, chime, 'pulse', 0.26, { duty: 0.25, pan: -0.32, lp: 0.55 });
      c.tone(t + 0.02, 0.18, chime * 1.5, 'fmBell', 0.26, { pan: 0.32 });
    },
    echo: () => { c.tone(t, 0.14, chime, 'fmBell', 0.32, { pan: -0.25 }); c.tone(t + 0.085, 0.14, chime * 1.25, 'fmBell', 0.2, { pan: 0.3 }); },
    evo: () => c.arpeggio(t, 0.048, 0.28, [0, 2, 4, 7, 9], 'lydian', 0.32, { pan0: -0.3, panStep: 0.15, att: 0.003, rel: 0.2 }),
    parry: () => {
      c.tone(t, 0.32, 1480, 'fmBell', 0.42, { att: 0.001, rel: 0.26 });
      c.tone(t, 0.22, 2217, 'sine', 0.22, { att: 0.001, rel: 0.18 });
      c.subDrop(t + 0.02, 0.26, 0.44);
    },
    burn: () => { c.whoosh(t, 0.14, 'up', 0.26); c.tone(t, 0.11, 520, 'saw', 0.18, { endHz: 880, lp: 0.35 }); },
  };
  cues[beat.kind]();
  if (beat.isFinishingBlow) c.impactSlap(t, 0.52);
}

function synthesizeSfxBuffer(
  dossier: MatchAnalysisDossier, storyboard: DirectorStoryboard, windows: SceneTimelineWindow[], sampleRate: number, sfxVolume: number,
): { canvas: SynthCanvas; cueCount: number } {
  const c = new SynthCanvas(storyboard.totalDurationSec, sampleRate, 0x5f8c0de9);
  const mode: ModeName = resolveDirectorSongPack(storyboard.musicArrangement).meta.mode;
  const moveMap = new Map<number, AnalyzedMove>(dossier.signatureMoves.map((m) => [m.moveIndex, m]));
  let cueCount = 0;

  const mixTaps = (times: number[], tapMode: ModeName, endSec: number, dur: number, panStep: number) => {
    times.forEach((t, i) => {
      if (t >= endSec) return;
      c.tone(t, dur, degreeToFreq(tapMode, 0, i * 2, 5), 'triangle', 0.34, { pan: (i - 1) * panStep, att: 0.002, rel: 0.055 });
      cueCount++;
    });
  };

  for (const { scene, sceneIndex, startSec, endSec, durationSec } of windows) {
    if (sceneIndex > 0) { c.whoosh(Math.max(0, startSec - 0.04), 0.16, 'up', 0.26); cueCount++; }
    if (scene.kind === 'cold_open_hook') {
      c.impactSlap(startSec + 0.06, 0.5);
      c.tone(startSec + 0.08, 0.4, degreeToFreq(mode, 0, 7, 5), 'fmBell', 0.3, { att: 0.003, rel: 0.32 });
      cueCount += 2;
    } else if (scene.kind === 'rules_micro_onboard') {
      mixTaps([0.35, 0.68, 1.0].map((dt) => startSec + dt), 'ionian', endSec, 0.08, 0.28);
      c.arpeggio(startSec + Math.min(1.32, durationSec * 0.45), 0.042, 0.25, [0, 2, 4, 7], 'ionian', 0.26, { pan0: -0.24, panStep: 0.16 });
      cueCount++;
    } else if (scene.kind === 'build_blueprint') {
      const n = clamp(scene.spotlightWeaponIds?.length ?? 3, 2, 4);
      for (let k = 0; k < n; k++) {
        const at = startSec + 0.28 + k * 0.32;
        if (at >= endSec) break;
        c.snare(at, 0.14);
        c.tone(at, 0.11, degreeToFreq(mode, 0, k * 2, 5), 'fmBell', 0.24, { pan: -0.3 + (k / Math.max(1, n - 1)) * 0.6 });
        cueCount++;
      }
      c.arpeggio(startSec + Math.min(durationSec * 0.55, 1.85), 0.05, 0.32, [0, 4, 7], 'lydian', 0.24);
      cueCount++;
    } else if (scene.kind === 'tactical_play' || scene.kind === 'climax_ko') {
      const move = scene.moveIndex !== undefined ? moveMap.get(scene.moveIndex) : undefined;
      const isClimax = scene.kind === 'climax_ko';
      const picks = move && move.pickOffsetsMs.length >= 3 ? move.pickOffsetsMs.slice(0, 3) : [0, 240, 480];
      const maxPick = Math.max(200, picks[picks.length - 1] ?? 480);
      const tapWin = Math.min(1.1, durationSec * 0.22), tapBase = startSec + 0.22;
      mixTaps(picks.map((ms) => tapBase + (ms / maxPick) * tapWin), mode, endSec, 0.085, 0.25);

      const freezeAt = tapBase + tapWin + 0.14;
      if (scene.callout && freezeAt < endSec) {
        c.whoosh(freezeAt, 0.24, 'down', 0.34);
        c.tone(freezeAt, 0.22, 660, 'saw', 0.2, { endHz: 110, lp: 0.3 });
        c.tone(freezeAt + 0.16, 0.28, degreeToFreq('lydian', 0, 7, 5), 'fmBell', 0.34);
        cueCount += 2;
      }
      const cascadeStart = startSec + Math.min(durationSec * 0.48, freezeAt - startSec + 0.85);
      const beats = move?.cascadeBeats ?? [];
      if (beats.length) {
        const maxBeatMs = Math.max(200, ...beats.map((b) => b.atMs));
        const span = Math.min(scene.useBulletTime ? 1.8 : 1.15, Math.max(0.45, endSec - cascadeStart - 0.55));
        beats.slice(0, 14).forEach((beat, bIdx) => {
          const t = cascadeStart + (beat.atMs / maxBeatMs) * span;
          if (t < endSec - 0.05) { mixCascadeBeatSfx(c, t, beat, bIdx, mode); cueCount++; }
        });
      } else {
        c.tone(cascadeStart, 0.2, degreeToFreq(mode, 0, 4, 5), 'fmBell', 0.34);
        c.subDrop(cascadeStart + 0.08, 0.32, 0.45);
        cueCount += 2;
      }
      if (scene.useImpactFrame) {
        const impactAt = Math.min(endSec - 0.45, cascadeStart + (scene.useBulletTime ? 0.55 : 0.22));
        if (impactAt > startSec) { c.impactSlap(impactAt, isClimax ? 0.64 : 0.5); cueCount++; }
      }
      if (scene.showEquationWaterfall) {
        const steps = clamp(move?.equationSteps.length ?? 4, 3, 5), eqStart = Math.min(endSec - 0.9, cascadeStart + 0.35);
        const eqDegs = Array.from({ length: steps }, (_, e) => ladderDegree('lydian', e * 2));
        c.arpeggio(eqStart, 0.14, 0.12, eqDegs, 'lydian', 0.22, { pan0: -0.25, panStep: 0.14, lastDur: 0.36, lastAmp: 0.38, maxEnd: endSec - 0.15 });
        if (eqStart + (steps - 1) * 0.14 < endSec - 0.15) c.subDrop(eqStart + (steps - 1) * 0.14, 0.28, 0.38);
        cueCount += eqDegs.filter((_, e) => eqStart + e * 0.14 < endSec - 0.15).length;
      }
      if (isClimax) {
        const koAt = Math.max(startSec + 0.5, endSec - 0.95);
        c.arpeggio(koAt, 0.068, 0.22, [0, 2, 4, 6, 7, 9, 11], 'lydian', 0.25, {
          keyShift: 2, lastDur: 0.55, lastAmp: 0.36, pan0: -0.3, panStep: 0.1, altPulse: true, lp: 0.45, maxEnd: endSec - 0.05,
        });
        c.crash(koAt + 0.28, 0.24);
        cueCount += 2;
      }
    } else if (scene.kind === 'damage_autopsy') {
      const degs = Array.from({ length: 8 }, (_, i) => ladderDegree('lydian', i + 2));
      c.arpeggio(startSec + 0.35, Math.min(durationSec * 0.55, 2.2) / 8, 0.16, degs, 'lydian', 0.2, {
        oct: 4, ampStep: 0.018, pan0: -0.35, panStep: 0.7 / 8, maxEnd: endSec - 0.2,
      });
      const crownAt = startSec + Math.min(durationSec * 0.65, 2.65);
      if (crownAt < endSec - 0.2) c.arpeggio(crownAt, 0.045, 0.34, [0, 4, 7, 11], 'lydian', 0.28);
      cueCount += 2;
    } else if (scene.kind === 'outro_cta') {
      c.kick(startSec + 0.24, 0.32);
      c.arpeggio(startSec + 0.24, 0.055, 0.48, [0, 2, 4, 7], 'ionian', 0.26, { pan0: -0.25, panStep: 0.16 });
      cueCount += 2;
    }
  }

  const total = c.left.length, fadeOut = Math.max(1, Math.floor(0.05 * sampleRate));
  for (let i = 0; i < total; i++) {
    const g = sfxVolume * (i > total - fadeOut ? (total - i) / fadeOut : 1);
    c.left[i] *= g;
    c.right[i] *= g;
  }
  return { canvas: c, cueCount };
}

export async function synthesizeTrioEvoMusicAndSfx(
  dossier: MatchAnalysisDossier, storyboard: DirectorStoryboard, options: SynthesizeAudioStemsOptions = {},
): Promise<SynthesizedAudioStems> {
  const t0 = Date.now(), sampleRate = options.sampleRate ?? SYNTH_SAMPLE_RATE, outputMode = options.outputMode ?? 'dataUri';
  const windows = computeSceneTimeline(storyboard), duckingIntervals = computeVoiceIntervals(storyboard);

  const musicCanvas = synthesizeMusicBuffer(dossier, storyboard, windows, sampleRate);
  applySidechainDucking(musicCanvas, duckingIntervals, options.duckDb ?? -9, options.musicVolume ?? 0.78);
  const musicWavBytes = encodeStereoFloatToWav(musicCanvas);
  const sfx = synthesizeSfxBuffer(dossier, storyboard, windows, sampleRate, options.sfxVolume ?? 0.9);
  const sfxWavBytes = encodeStereoFloatToWav(sfx.canvas);

  const [musicFilePath, sfxFilePath] = options.outDir
    ? await Promise.all([writeBinaryInDir(options.outDir, 'music-bed.wav', musicWavBytes), writeBinaryInDir(options.outDir, 'sfx-stem.wav', sfxWavBytes)])
    : [undefined, undefined];

  return {
    musicAudioSrc: outputMode === 'filePath' && musicFilePath ? musicFilePath : wavBytesToDataUri(musicWavBytes),
    sfxAudioSrc: outputMode === 'filePath' && sfxFilePath ? sfxFilePath : wavBytesToDataUri(sfxWavBytes),
    musicWavBytes, sfxWavBytes, musicFilePath, sfxFilePath,
    durationSec: storyboard.totalDurationSec, sampleRate, duckingIntervals, sfxCueCount: sfx.cueCount, synthMs: Date.now() - t0,
  };
}
