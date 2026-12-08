/**
 * TrioEvo Director's Cut — Procedural Music & Frame-Locked SFX Stem Synthesizer (`src/director/audioSynth.ts`).
 *
 * Pure TypeScript 48 kHz 16-bit stereo PCM WAV synthesizer with ZERO WebAudio, DOM,
 * or React Native dependencies — runs identically in Node CLI, Jest, and Cloudflare
 * Containers in ~30–120ms.
 *
 * Reads TrioEvo's canonical melodies (`introPickup`, `theme`, `themeBattleB`, `themeB`),
 * biome/boss arrangements, chord progressions (`theory.ts`), and equipped weapon riffs
 * (`FACTORY_AUDIO_CONFIG` from `src/audio/defaults.ts`) to synthesize:
 *  1. A punchy chiptune+synthwave backing track with automatic `-9 dB` sidechain
 *     narration ducking during voiceover windows and full swells during drops.
 *  2. A frame-locked procedural SFX stem (card taps, Set chimes, laser zaps,
 *     bass booms, freeze-frame record-stop whoosh, Persona impact slap, evolution
 *     chimes, DamageStory rising arpeggio, and KO fanfare).
 */
import { FACTORY_AUDIO_CONFIG } from '../audio/defaults';
import {
  chordRoot,
  degreeToFreq,
  ladderDegree,
  parseNote,
  strum,
  type ModeName,
} from '../audio/theory';
import { wavBytesToDataUri, wrapPcmAsWav } from './geminiVoice';
import type {
  AnalyzedMove,
  DirectorScenePlan,
  DirectorStoryboard,
  EvaluatedCascadeBeat,
  MatchAnalysisDossier,
} from './storyboardSchema';

export const SYNTH_SAMPLE_RATE = 48_000;
export const SYNTH_CHANNELS = 2;
export const SYNTH_BITS_PER_SAMPLE = 16;

export interface VoiceActivityInterval {
  sceneId: string;
  startSec: number;
  endSec: number;
}

export interface SceneTimelineWindow {
  scene: DirectorScenePlan;
  sceneIndex: number;
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface SynthesizeAudioStemsOptions {
  /** Output PCM sample rate in Hz. Default `48000`. */
  sampleRate?: number;
  /** Optional directory where `music-bed.wav` and `sfx-stem.wav` will also be written. */
  outDir?: string;
  /**
   * How `musicAudioSrc` / `sfxAudioSrc` are populated:
   *  - `'dataUri'` (default): self-contained `data:audio/wav;base64,...` (works everywhere in Remotion!)
   *  - `'filePath'`: written file paths inside `outDir` (requires `outDir`)
   */
  outputMode?: 'dataUri' | 'filePath';
  /** Master music stem gain (`0..1.2`). Default `0.78`. */
  musicVolume?: number;
  /** Master SFX stem gain (`0..1.2`). Default `0.9`. */
  sfxVolume?: number;
  /** Sidechain ducking depth under active voiceover in dB (negative). Default `-9`. */
  duckDb?: number;
}

export interface SynthesizedAudioStems {
  musicAudioSrc: string;
  sfxAudioSrc: string;
  musicWavBytes: Uint8Array;
  sfxWavBytes: Uint8Array;
  musicFilePath?: string;
  sfxFilePath?: string;
  durationSec: number;
  sampleRate: number;
  duckingIntervals: VoiceActivityInterval[];
  sfxCueCount: number;
  synthMs: number;
}

// ─── Precomputed Wavetables & Fast Deterministic PRNG ───────────────────────

const TABLE_SIZE = 4096;
const TABLE_MASK = TABLE_SIZE - 1;
const SINE_TABLE = new Float32Array(TABLE_SIZE);
const TRI_TABLE = new Float32Array(TABLE_SIZE);

for (let i = 0; i < TABLE_SIZE; i++) {
  const phase = i / TABLE_SIZE;
  SINE_TABLE[i] = Math.sin(phase * Math.PI * 2);
  TRI_TABLE[i] = phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4;
}

class FastRng {
  private state: number;
  constructor(seed = 0x51a7f00d) {
    this.state = seed >>> 0 || 0x12345678;
  }
  /** Uniform white noise in `[-1, 1]`. */
  nextSigned(): number {
    let x = this.state;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.state = x >>> 0;
    return (this.state / 0xffffffff) * 2 - 1;
  }
}

type OscKind = 'sine' | 'triangle' | 'pulse' | 'saw' | 'fmBell';

interface ToneParams {
  startSec: number;
  durSec: number;
  freqHz: number;
  endFreqHz?: number;
  osc: OscKind;
  duty?: number;
  amp: number;
  pan?: number; // -1 left .. +1 right
  attackSec?: number;
  releaseSec?: number;
  lpAlpha?: number; // 0..1 (1 = unfiltered, smaller = warmer low-pass)
  vibratoDepth?: number; // fraction e.g. 0.004
  vibratoHz?: number;
}

/**
 * Render a single pitched voice directly into stereo Float32 buffers over `[s0, s1]`.
 * Zero heap allocations per call.
 */
function mixTone(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  p: ToneParams,
): void {
  const totalSamples = left.length;
  const s0 = Math.max(0, Math.floor(p.startSec * sampleRate));
  const durSamples = Math.max(1, Math.floor(p.durSec * sampleRate));
  const s1 = Math.min(totalSamples, s0 + durSamples);
  if (s0 >= s1 || p.freqHz <= 15 || p.amp <= 0) return;

  const pan = Math.max(-1, Math.min(1, p.pan ?? 0));
  const gainL = p.amp * Math.sqrt(0.5 * (1 - pan));
  const gainR = p.amp * Math.sqrt(0.5 * (1 + pan));

  const attackSamples = Math.max(1, Math.floor((p.attackSec ?? 0.006) * sampleRate));
  const releaseSamples = Math.max(1, Math.floor((p.releaseSec ?? Math.min(0.06, p.durSec * 0.4)) * sampleRate));
  const relStart = durSamples - releaseSamples;
  const invAttack = 1 / attackSamples;
  const invRelease = 1 / releaseSamples;
  const duty = p.duty ?? 0.25;
  const lpAlpha = p.lpAlpha ?? 0.55;
  const useLp = lpAlpha < 0.99;
  const hasGlide = p.endFreqHz !== undefined && Math.abs(p.endFreqHz - p.freqHz) > 0.5;
  const endFreq = p.endFreqHz ?? p.freqHz;
  const freqDelta = endFreq - p.freqHz;
  const invDur = 1 / durSamples;
  const invSr = 1 / sampleRate;
  const vibDepth = p.vibratoDepth ?? 0;
  const vibInc = ((p.vibratoHz ?? 5.5) * TABLE_SIZE) * invSr;
  const baseInc = p.freqHz * invSr;

  let phase = 0;
  let modPhase = 0;
  let vibPhase = 0;
  let lpState = 0;

  // Fast specialized paths hoist oscillator & modulation checks out of the sample loop
  if (!hasGlide && vibDepth === 0) {
    if (p.osc === 'triangle') {
      const inc = baseInc * TABLE_SIZE;
      let tblIdx = 0;
      for (let idx = s0; idx < s1; idx++) {
        const n = idx - s0;
        const env = n < attackSamples ? n * invAttack : n > relStart ? (durSamples - n) * invRelease : 1;
        let sample = TRI_TABLE[(tblIdx | 0) & TABLE_MASK];
        tblIdx += inc;
        if (useLp) {
          lpState += lpAlpha * (sample - lpState);
          sample = lpState;
        }
        const shaped = sample * env;
        left[idx] += shaped * gainL;
        right[idx] += shaped * gainR;
      }
      return;
    }

    if (p.osc === 'pulse') {
      for (let idx = s0; idx < s1; idx++) {
        const n = idx - s0;
        const env = n < attackSamples ? n * invAttack : n > relStart ? (durSamples - n) * invRelease : 1;
        phase += baseInc;
        if (phase >= 1) phase -= 1;
        let sample = phase < duty ? 1 : -1;
        if (useLp) {
          lpState += lpAlpha * (sample - lpState);
          sample = lpState;
        }
        const shaped = sample * env;
        left[idx] += shaped * gainL;
        right[idx] += shaped * gainR;
      }
      return;
    }

    if (p.osc === 'fmBell') {
      const modInc = baseInc * 2.0 * TABLE_SIZE;
      const carInc = baseInc * TABLE_SIZE;
      const modDecayMul = Math.exp(-9.5 * invSr);
      let modEnv = 1.45 * 0.16 * TABLE_SIZE;
      let carTbl = 0;
      let modTbl = 0;
      for (let idx = s0; idx < s1; idx++) {
        const n = idx - s0;
        const env = n < attackSamples ? n * invAttack : n > relStart ? (durSamples - n) * invRelease : 1;
        const modVal = SINE_TABLE[(modTbl | 0) & TABLE_MASK] * modEnv;
        modEnv *= modDecayMul;
        const sample = SINE_TABLE[((carTbl + modVal) | 0) & TABLE_MASK];
        carTbl += carInc;
        modTbl += modInc;
        const shaped = sample * env;
        left[idx] += shaped * gainL;
        right[idx] += shaped * gainR;
      }
      return;
    }
  }

  const modDecayMul = Math.exp(-9.5 * invSr);
  let modEnv = 1.45;
  for (let idx = s0; idx < s1; idx++) {
    const n = idx - s0;
    const env = n < attackSamples ? n * invAttack : n > relStart ? (durSamples - n) * invRelease : 1;

    let freq = hasGlide ? p.freqHz + freqDelta * (n * invDur) : p.freqHz;
    if (vibDepth > 0 && n > attackSamples * 3) {
      freq *= 1 + vibDepth * SINE_TABLE[(vibPhase | 0) & TABLE_MASK];
      vibPhase += vibInc;
    }

    phase += freq * invSr;
    if (phase >= 1) phase -= Math.floor(phase);

    let sample = 0;
    if (p.osc === 'sine') {
      sample = SINE_TABLE[((phase * TABLE_SIZE) | 0) & TABLE_MASK];
    } else if (p.osc === 'triangle') {
      sample = TRI_TABLE[((phase * TABLE_SIZE) | 0) & TABLE_MASK];
    } else if (p.osc === 'pulse') {
      sample = phase < duty ? 1 : -1;
    } else if (p.osc === 'saw') {
      sample = phase * 2 - 1;
    } else {
      modPhase += freq * 2.0 * invSr;
      if (modPhase >= 1) modPhase -= Math.floor(modPhase);
      const modVal = SINE_TABLE[((modPhase * TABLE_SIZE) | 0) & TABLE_MASK] * modEnv;
      modEnv *= modDecayMul;
      const carrierIdx = ((phase + modVal * 0.16) * TABLE_SIZE) | 0;
      sample = SINE_TABLE[carrierIdx & TABLE_MASK];
    }

    if (useLp) {
      lpState += lpAlpha * (sample - lpState);
      sample = lpState;
    }

    const shaped = sample * env;
    left[idx] += shaped * gainL;
    right[idx] += shaped * gainR;
  }
}

// ─── Procedural Percussion & Foley Primitives ───────────────────────────────

function mixKick(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  amp = 0.44,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.floor(0.15 * sampleRate);
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const invSr = 1 / sampleRate;
  const pitchMul = Math.exp(-34 * invSr);
  const envMul = Math.exp(-17 * invSr);
  const clickLen = Math.floor(0.004 * sampleRate);
  const invClick = clickLen > 0 ? 1 / clickLen : 0;
  let pitchEnv = 115;
  let bodyEnv = amp;
  let phase = 0;
  for (let i = s0; i < s1; i++) {
    const n = i - s0;
    const freq = 46 + pitchEnv;
    pitchEnv *= pitchMul;
    phase += freq * invSr * TABLE_SIZE;
    const body = SINE_TABLE[(phase | 0) & TABLE_MASK] * bodyEnv;
    bodyEnv *= envMul;
    const click = n < clickLen ? (1 - n * invClick) * 0.4 * amp : 0;
    const v = body + click;
    left[i] += v;
    right[i] += v;
  }
}

function mixSnare(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  rng: FastRng,
  amp = 0.28,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.floor(0.14 * sampleRate);
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const invSr = 1 / sampleRate;
  const pitchMul = Math.exp(-38 * invSr);
  const bodyMul = Math.exp(-28 * invSr);
  const wireMul = Math.exp(-19 * invSr);
  let pitchEnv = 85;
  let bodyEnv = 0.55 * amp;
  let wireEnv = 0.85 * amp;
  let phase = 0;
  let hpPrev = 0;
  let lpNoise = 0;
  for (let i = s0; i < s1; i++) {
    const freq = 135 + pitchEnv;
    pitchEnv *= pitchMul;
    phase += freq * invSr * TABLE_SIZE;
    const body = SINE_TABLE[(phase | 0) & TABLE_MASK] * bodyEnv;
    bodyEnv *= bodyMul;
    const white = rng.nextSigned();
    const hp = white - hpPrev * 0.72;
    hpPrev = white;
    lpNoise += 0.42 * (hp - lpNoise);
    const wire = lpNoise * wireEnv;
    wireEnv *= wireMul;
    const v = body + wire;
    left[i] += v * 0.96;
    right[i] += v * 1.04;
  }
}

function mixHat(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  rng: FastRng,
  open: boolean,
  amp = 0.14,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const dur = open ? 0.15 : 0.04;
  const len = Math.floor(dur * sampleRate);
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const envMul = Math.exp(-(open ? 15 : 68) / sampleRate);
  let env = amp;
  let prev = 0;
  const panL = open ? 0.62 : 0.78;
  const panR = open ? 0.82 : 0.66;
  for (let i = s0; i < s1; i++) {
    const n = rng.nextSigned();
    const hp = n - prev * 0.88;
    prev = n;
    const v = hp * env;
    env *= envMul;
    left[i] += v * panL;
    right[i] += v * panR;
  }
}

function mixCrash(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  rng: FastRng,
  amp = 0.18,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.floor(0.65 * sampleRate);
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const envMul = Math.exp(-4.5 / sampleRate);
  let env = amp;
  let prev = 0;
  let bp = 0;
  for (let i = s0; i < s1; i++) {
    const n = rng.nextSigned();
    const hp = n - prev * 0.82;
    prev = n;
    bp += 0.35 * (hp - bp);
    const v = bp * env;
    env *= envMul;
    left[i] += v * 0.75;
    right[i] += v * 0.85;
  }
}

function mixWhoosh(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec: number,
  rng: FastRng,
  direction: 'up' | 'down',
  amp = 0.3,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const invLen = 1 / len;
  let lp = 0;
  let prev = 0;
  for (let i = s0; i < s1; i++) {
    const u = (i - s0) * invLen;
    const env = SINE_TABLE[((u * 0.5 * TABLE_SIZE) | 0) & TABLE_MASK];
    const alpha = direction === 'up' ? 0.05 + u * 0.42 : 0.46 - u * 0.4;
    const n = rng.nextSigned();
    const hp = n - prev * 0.45;
    prev = n;
    lp += alpha * (hp - lp);
    const v = lp * env * amp;
    const panL = direction === 'up' ? 1.0 - u * 0.5 : 0.5 + u * 0.5;
    const panR = 1.5 - panL;
    left[i] += v * panL;
    right[i] += v * panR;
  }
}

function mixSubDrop(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  durSec = 0.42,
  amp = 0.56,
): void {
  const s0 = Math.max(0, Math.floor(startSec * sampleRate));
  const len = Math.max(1, Math.floor(durSec * sampleRate));
  const s1 = Math.min(left.length, s0 + len);
  if (s0 >= s1) return;

  const invSr = 1 / sampleRate;
  const pitchMul = Math.exp(-9.5 * invSr);
  const envMul = Math.exp(-5.2 * invSr);
  const attackLen = Math.max(1, Math.floor(0.004 * sampleRate));
  const invAttack = 1 / attackLen;
  let pitchEnv = 92;
  let env = amp;
  let phase = 0;
  for (let i = s0; i < s1; i++) {
    const n = i - s0;
    const freq = 30 + pitchEnv;
    pitchEnv *= pitchMul;
    phase += freq * invSr * TABLE_SIZE;
    const att = n < attackLen ? n * invAttack : 1;
    const v = SINE_TABLE[(phase | 0) & TABLE_MASK] * env * att;
    env *= envMul;
    left[i] += v;
    right[i] += v;
  }
}

function mixImpactSlap(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  startSec: number,
  rng: FastRng,
  amp = 0.58,
): void {
  // Razor-sharp Persona/Manga comic slap + deep sub punch + crystal shatter overtone
  mixSubDrop(left, right, sampleRate, startSec, 0.36, amp * 0.92);
  mixSnare(left, right, sampleRate, startSec, rng, amp * 0.72);
  mixTone(left, right, sampleRate, {
    startSec,
    durSec: 0.14,
    freqHz: 1180,
    endFreqHz: 320,
    osc: 'pulse',
    duty: 0.125,
    amp: amp * 0.35,
    attackSec: 0.001,
    releaseSec: 0.09,
    lpAlpha: 0.72,
  });
  mixTone(left, right, sampleRate, {
    startSec: startSec + 0.015,
    durSec: 0.22,
    freqHz: 1760,
    osc: 'fmBell',
    amp: amp * 0.28,
    pan: 0.25,
    attackSec: 0.002,
    releaseSec: 0.18,
  });
}

// ─── Timeline & Sidechain Ducking Helpers ───────────────────────────────────

/** Parse a TrioEvo bar string (like `FACTORY_AUDIO_CONFIG.melodies.theme`) into 16th-note tokens. */
function parseBarTokens(raw: string): string[] {
  return raw
    .trim()
    .split(/\s+/)
    .filter((t) => t !== '|');
}

/** Resolve exact frame-aligned scene start/end windows matching Remotion `<Sequence>`. */
export function computeSceneTimeline(storyboard: DirectorStoryboard): SceneTimelineWindow[] {
  const fps = storyboard.fps || 60;
  const windows: SceneTimelineWindow[] = [];
  let cursorFrames = 0;

  for (let i = 0; i < storyboard.scenes.length; i++) {
    const scene = storyboard.scenes[i];
    const sceneFrames = Math.max(1, Math.round(scene.durationSec * fps));
    const startSec = cursorFrames / fps;
    const durationSec = sceneFrames / fps;
    windows.push({
      scene,
      sceneIndex: i,
      startSec,
      endSec: startSec + durationSec,
      durationSec,
    });
    cursorFrames += sceneFrames;
  }

  return windows;
}

/** Compute exact global voiceover-active intervals across all scenes for automatic sidechain ducking. */
export function computeVoiceIntervals(storyboard: DirectorStoryboard): VoiceActivityInterval[] {
  const windows = computeSceneTimeline(storyboard);
  const intervals: VoiceActivityInterval[] = [];

  for (const w of windows) {
    const offset = w.scene.voiceStartOffsetSec ?? 0.15;
    const voiceDur =
      w.scene.voiceDurationSec !== undefined
        ? w.scene.voiceDurationSec
        : Math.max(0, w.durationSec - offset - 0.35);
    if (voiceDur > 0.05) {
      intervals.push({
        sceneId: w.scene.id,
        startSec: w.startSec + offset,
        endSec: Math.min(w.endSec, w.startSec + offset + voiceDur),
      });
    }
  }
  return intervals;
}

/**
 * Apply smooth automatic sidechain narration ducking (`-9 dB` under active voiceover,
 * full punchy swell during impact drops, hooks, and transitions) + clean edge fades.
 */
function applySidechainDucking(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  intervals: VoiceActivityInterval[],
  duckDb: number,
  masterGain: number,
): void {
  const totalSamples = left.length;
  const duckGain = Math.pow(10, duckDb / 20); // -9 dB ≈ 0.3548

  // Convert intervals to sorted sample spans with a 25ms look-ahead pre-duck
  const lookahead = Math.floor(0.025 * sampleRate);
  const spans = intervals
    .map((iv) => ({
      start: Math.max(0, Math.floor(iv.startSec * sampleRate) - lookahead),
      end: Math.min(totalSamples, Math.ceil(iv.endSec * sampleRate)),
    }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  // One-pole attack/release smoothing constants (45ms attack, 140ms release)
  const attackCoeff = 1 - Math.exp(-1 / (0.045 * sampleRate));
  const releaseCoeff = 1 - Math.exp(-1 / (0.14 * sampleRate));
  const fadeInSamples = Math.max(1, Math.floor(0.03 * sampleRate));
  const fadeOutSamples = Math.max(1, Math.floor(0.45 * sampleRate));

  let env = 1.0;
  let spanIdx = 0;

  for (let i = 0; i < totalSamples; i++) {
    while (spanIdx < spans.length && i >= spans[spanIdx].end) {
      spanIdx++;
    }
    const active = spanIdx < spans.length && i >= spans[spanIdx].start;
    const target = active ? duckGain : 1.0;
    const coeff = target < env ? attackCoeff : releaseCoeff;
    env += (target - env) * coeff;

    let edge = 1.0;
    if (i < fadeInSamples) {
      edge = i / fadeInSamples;
    } else if (i > totalSamples - fadeOutSamples) {
      edge = Math.max(0, (totalSamples - i) / fadeOutSamples);
    }

    const g = env * edge * masterGain;
    left[i] *= g;
    right[i] *= g;
  }
}

/** Soft-saturate and encode stereo Float32 buffers into a 16-bit PCM RIFF/WAVE Uint8Array. */
function encodeStereoFloatToWav(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
): Uint8Array {
  const numFrames = left.length;
  const pcmBytes = new Uint8Array(numFrames * 4); // 2 channels * 2 bytes
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);

  for (let i = 0; i < numFrames; i++) {
    // Fast transparent soft limiter (`x / (1 + 0.25 * |x|)` keeps peaks lush & clip-free)
    const rawL = left[i];
    const rawR = right[i];
    const satL = rawL / (1 + Math.abs(rawL) * 0.28);
    const satR = rawR / (1 + Math.abs(rawR) * 0.28);
    const clampedL = satL > 0.99 ? 0.99 : satL < -0.99 ? -0.99 : satL;
    const clampedR = satR > 0.99 ? 0.99 : satR < -0.99 ? -0.99 : satR;
    const byteOffset = i * 4;
    view.setInt16(byteOffset, (clampedL * 32767) | 0, true);
    view.setInt16(byteOffset + 2, (clampedR * 32767) | 0, true);
  }

  return wrapPcmAsWav(pcmBytes, sampleRate, SYNTH_CHANNELS, SYNTH_BITS_PER_SAMPLE);
}

// ─── Music Stem Synthesizer (TrioEvo Real Melodies & Chords) ────────────────

function synthesizeMusicBuffer(
  dossier: MatchAnalysisDossier,
  storyboard: DirectorStoryboard,
  windows: SceneTimelineWindow[],
  sampleRate: number,
): { left: Float32Array; right: Float32Array } {
  const totalSec = Math.max(0.5, storyboard.totalDurationSec);
  const totalSamples = Math.max(1, Math.ceil(totalSec * sampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = new FastRng(0x7210e701);

  const arrangementName = storyboard.musicArrangement || 'summit';
  const arr =
    FACTORY_AUDIO_CONFIG.arrangements[arrangementName] ??
    FACTORY_AUDIO_CONFIG.arrangements.summit;

  const bpm = storyboard.musicBpm || arr.bpm || 128;
  const mode: ModeName = arr.mode || 'mixolydian';
  const baseKey = arr.key ?? 0;
  const stepSec = 60 / bpm / 4; // 16th note duration

  const introTokens = parseBarTokens(FACTORY_AUDIO_CONFIG.melodies.introPickup);
  const themeA = parseBarTokens(FACTORY_AUDIO_CONFIG.melodies.theme);
  const themeB = parseBarTokens(
    arr.sectionB === 'battle'
      ? FACTORY_AUDIO_CONFIG.melodies.themeBattleB
      : FACTORY_AUDIO_CONFIG.melodies.themeB,
  );
  const bassPattern = arr.bass;
  const drumPattern = arr.drums;

  // Optional MVP weapon riff woven into B-section bars ("A build you can hear")
  const mvpWeaponId = dossier.weapons[0]?.id;
  const mvpVoice = mvpWeaponId ? FACTORY_AUDIO_CONFIG.weapons[mvpWeaponId] : undefined;

  // Detect climax window so the track lifts +2 semitones & adds energy on KO climax!
  const climaxWindow = windows.find((w) => w.scene.kind === 'climax_ko');

  const totalSteps = Math.ceil(totalSec / stepSec);

  for (let step = 0; step < totalSteps; step++) {
    const t = step * stepSec;
    if (t >= totalSec) break;

    const inClimax =
      climaxWindow !== undefined && t >= climaxWindow.startSec && t < climaxWindow.endSec;
    const keyShift = inClimax ? baseKey + 2 : baseKey;

    const bar = Math.floor(step / 16);
    const stepInBar = step % 16;
    const rootDeg = chordRoot(mode, bar);

    // 1. Lead melody: bar 0 plays crisp INTRO_PICKUP, then 16-bar A-B form (`THEME` + `THEME_BATTLE_B`)
    let melodyToken = '.';
    let melodySource: string[] = themeA;
    let melodyPos = 0;

    if (bar === 0) {
      melodySource = introTokens;
      melodyPos = stepInBar;
      melodyToken = introTokens[melodyPos] ?? '.';
    } else {
      const formStep = (step - 16) % 256; // 16 bars = 256 16th-steps
      if (formStep < 128) {
        melodySource = themeA;
        melodyPos = formStep;
      } else {
        melodySource = themeB;
        melodyPos = formStep - 128;
      }
      melodyToken = melodySource[melodyPos] ?? '.';
    }

    if (melodyToken !== '.' && melodyToken !== '-') {
      const parsed = parseNote(melodyToken);
      if (parsed) {
        // Count held `-` steps ahead so sustained notes sing smoothly
        let holdSteps = 1;
        while (
          melodyPos + holdSteps < melodySource.length &&
          melodySource[melodyPos + holdSteps] === '-'
        ) {
          holdSteps++;
        }
        const octaveOffset = Math.round((arr.leadOctave ?? 0) / 12);
        const freq = degreeToFreq(mode, keyShift, parsed.degree, parsed.octave + octaveOffset);
        const noteDur = holdSteps * stepSec * 0.94;
        const leadAmp = 0.16 * (arr.leadVol ?? 0.7) * (inClimax ? 1.15 : 1.0);

        // Warm stereo-chorused pulse lead
        mixTone(left, right, sampleRate, {
          startSec: t,
          durSec: noteDur,
          freqHz: freq,
          osc: 'pulse',
          duty: arr.leadDuty ?? 0.25,
          amp: leadAmp,
          pan: -0.12,
          attackSec: 0.008,
          releaseSec: Math.min(0.08, noteDur * 0.35),
          lpAlpha: 0.32,
          vibratoDepth: holdSteps >= 3 ? (arr.leadVibrato ?? 0.004) : 0,
        });
        mixTone(left, right, sampleRate, {
          startSec: t,
          durSec: noteDur,
          freqHz: freq * 1.003,
          osc: 'triangle',
          amp: leadAmp * 0.55,
          pan: 0.14,
          attackSec: 0.01,
          releaseSec: Math.min(0.08, noteDur * 0.35),
          lpAlpha: 0.45,
        });
      }
    }

    // 2. Warm Chord Pad on bar downbeats (gentle bed that never crowds the voice)
    if (stepInBar === 0) {
      const chordDegs = strum(rootDeg).slice(0, 3);
      const barDur = 16 * stepSec;
      for (let c = 0; c < chordDegs.length; c++) {
        const padFreq = degreeToFreq(mode, keyShift, chordDegs[c], 3);
        mixTone(left, right, sampleRate, {
          startSec: t,
          durSec: barDur * 0.98,
          freqHz: padFreq,
          osc: 'triangle',
          amp: 0.065,
          pan: c === 0 ? -0.35 : c === 1 ? 0.35 : 0,
          attackSec: 0.06,
          releaseSec: 0.12,
          lpAlpha: 0.22,
        });
      }
      // Subtle crash on bar 1 (drop after intro) & climax downbeats
      if (bar === 1 || (inClimax && bar % 4 === 0)) {
        mixCrash(left, right, sampleRate, t, rng, 0.14);
      }
    }

    // 3. Punchy Triangle + Filtered Saw Bass following arrangement's 16-step pattern
    const bassTok = bassPattern[stepInBar] ?? '.';
    if (bassTok !== '.' && bassTok !== '-') {
      let hold = 1;
      while (stepInBar + hold < 16 && bassPattern[stepInBar + hold] === '-') hold++;
      const offsetDeg =
        bassTok === 'R'
          ? 0
          : bassTok === '3'
            ? 2
            : bassTok === '5'
              ? 4
              : bassTok === '7'
                ? 6
                : bassTok === '8'
                  ? 7
                  : 0;
      const bassFreq = degreeToFreq(mode, keyShift, rootDeg + offsetDeg, arr.bassOctave ?? 2);
      const bassDur = Math.max(stepSec * 0.85, hold * stepSec * 0.92);

      mixTone(left, right, sampleRate, {
        startSec: t,
        durSec: bassDur,
        freqHz: bassFreq,
        osc: 'triangle',
        amp: 0.24,
        pan: 0,
        attackSec: 0.004,
        releaseSec: 0.04,
        lpAlpha: 0.42,
      });
      mixTone(left, right, sampleRate, {
        startSec: t,
        durSec: bassDur * 0.8,
        freqHz: bassFreq * 2,
        osc: 'saw',
        amp: 0.075,
        pan: 0,
        attackSec: 0.005,
        releaseSec: 0.035,
        lpAlpha: 0.18,
      });
    }

    // 4. Shimmering Chord Arpeggio (16th-note bounce on enabled arrangements or during climax)
    if ((arr.arp || inClimax) && stepInBar % 2 === 0 && bar >= 1) {
      const chordDegs = strum(rootDeg);
      const arpDeg = chordDegs[(stepInBar / 2) % chordDegs.length];
      const arpFreq = degreeToFreq(mode, keyShift, arpDeg, 4);
      mixTone(left, right, sampleRate, {
        startSec: t,
        durSec: stepSec * 1.15,
        freqHz: arpFreq,
        osc: 'pulse',
        duty: arr.arpDuty ?? 0.125,
        amp: inClimax ? 0.075 : 0.055,
        pan: (stepInBar % 4 === 0 ? -0.38 : 0.38),
        attackSec: 0.004,
        releaseSec: 0.045,
        lpAlpha: 0.34,
      });
    }

    // 5. Equipped MVP Weapon Signature Riff Accent (woven softly on alternating B-section bars)
    if (mvpVoice && bar >= 2 && bar % 2 === 1) {
      const riffChar = mvpVoice.riff[stepInBar];
      if (riffChar && riffChar >= '0' && riffChar <= '9') {
        const stepAboveRoot = riffChar.charCodeAt(0) - 48;
        const riffFreq = degreeToFreq(
          mode,
          keyShift,
          rootDeg + stepAboveRoot,
          Math.min(5, Math.max(4, mvpVoice.octave)),
        );
        mixTone(left, right, sampleRate, {
          startSec: t,
          durSec: stepSec * 1.2,
          freqHz: riffFreq,
          osc: 'fmBell',
          amp: 0.055,
          pan: mvpVoice.pan ?? 0.3,
          attackSec: 0.004,
          releaseSec: 0.06,
        });
      }
    }

    // 6. Crisp Procedural Drums (`k`, `s`, `h`, `o`)
    const drumTok = drumPattern[stepInBar] ?? '.';
    if (bar >= 1 || stepInBar >= 12) {
      if (drumTok === 'k') {
        mixKick(left, right, sampleRate, t, inClimax ? 0.44 : 0.36);
      } else if (drumTok === 's') {
        mixSnare(left, right, sampleRate, t, rng, inClimax ? 0.28 : 0.22);
      } else if (drumTok === 'h') {
        mixHat(left, right, sampleRate, t, rng, false, 0.11);
      } else if (drumTok === 'o') {
        mixHat(left, right, sampleRate, t, rng, true, 0.13);
      }
    }
  }

  return { left, right };
}

// ─── Frame-Locked Procedural SFX Stem Synthesizer ───────────────────────────

function mixCascadeBeatSfx(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  tSec: number,
  beat: EvaluatedCascadeBeat,
  beatIdx: number,
  mode: ModeName,
  rng: FastRng,
): void {
  const rungDeg = ladderDegree(mode, Math.min(14, beatIdx));
  const chimeFreq = degreeToFreq(mode, 0, rungDeg, 5);

  switch (beat.kind) {
    case 'hit':
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.14,
        freqHz: chimeFreq,
        osc: 'fmBell',
        amp: 0.34,
        pan: -0.15 + (beatIdx % 3) * 0.15,
        attackSec: 0.002,
        releaseSec: 0.1,
      });
      mixKick(left, right, sampleRate, tSec, 0.28);
      break;
    case 'blast':
      mixSubDrop(left, right, sampleRate, tSec, 0.28, 0.48);
      mixSnare(left, right, sampleRate, tSec, rng, 0.32);
      break;
    case 'laser':
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.19,
        freqHz: 1850,
        endFreqHz: 260,
        osc: 'saw',
        amp: 0.3,
        pan: 0.22,
        attackSec: 0.002,
        releaseSec: 0.06,
        lpAlpha: 0.55,
      });
      break;
    case 'ricochet':
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.13,
        freqHz: chimeFreq * 1.5,
        endFreqHz: chimeFreq * 1.15,
        osc: 'fmBell',
        amp: 0.3,
        pan: beatIdx % 2 === 0 ? -0.45 : 0.45,
        attackSec: 0.001,
        releaseSec: 0.09,
      });
      break;
    case 'link_burst':
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.18,
        freqHz: chimeFreq,
        osc: 'pulse',
        duty: 0.25,
        amp: 0.26,
        pan: -0.32,
        lpAlpha: 0.55,
      });
      mixTone(left, right, sampleRate, {
        startSec: tSec + 0.02,
        durSec: 0.18,
        freqHz: chimeFreq * 1.5,
        osc: 'fmBell',
        amp: 0.26,
        pan: 0.32,
      });
      break;
    case 'echo':
      for (let e = 0; e < 2; e++) {
        mixTone(left, right, sampleRate, {
          startSec: tSec + e * 0.085,
          durSec: 0.14,
          freqHz: chimeFreq * (e === 0 ? 1 : 1.25),
          osc: 'fmBell',
          amp: e === 0 ? 0.32 : 0.2,
          pan: e === 0 ? -0.25 : 0.3,
        });
      }
      break;
    case 'evo': {
      // Triumphant rising major-9th evolution chime!
      const evoNotes = [0, 2, 4, 7, 9];
      evoNotes.forEach((deg, nIdx) => {
        mixTone(left, right, sampleRate, {
          startSec: tSec + nIdx * 0.048,
          durSec: 0.28,
          freqHz: degreeToFreq('lydian', 0, deg, 5),
          osc: 'fmBell',
          amp: 0.32,
          pan: -0.3 + nIdx * 0.15,
          attackSec: 0.003,
          releaseSec: 0.2,
        });
      });
      break;
    }
    case 'parry':
      // Metallic parry clang + resonant harmonic counter-boom
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.32,
        freqHz: 1480,
        osc: 'fmBell',
        amp: 0.42,
        pan: 0,
        attackSec: 0.001,
        releaseSec: 0.26,
      });
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.22,
        freqHz: 2217,
        osc: 'sine',
        amp: 0.22,
        attackSec: 0.001,
        releaseSec: 0.18,
      });
      mixSubDrop(left, right, sampleRate, tSec + 0.02, 0.26, 0.44);
      break;
    case 'burn':
      mixWhoosh(left, right, sampleRate, tSec, 0.14, rng, 'up', 0.26);
      mixTone(left, right, sampleRate, {
        startSec: tSec,
        durSec: 0.11,
        freqHz: 520,
        endFreqHz: 880,
        osc: 'saw',
        amp: 0.18,
        lpAlpha: 0.35,
      });
      break;
  }

  if (beat.isFinishingBlow) {
    mixImpactSlap(left, right, sampleRate, tSec, rng, 0.52);
  }
}

function synthesizeSfxBuffer(
  dossier: MatchAnalysisDossier,
  storyboard: DirectorStoryboard,
  windows: SceneTimelineWindow[],
  sampleRate: number,
  sfxVolume: number,
): { left: Float32Array; right: Float32Array; cueCount: number } {
  const totalSec = Math.max(0.5, storyboard.totalDurationSec);
  const totalSamples = Math.max(1, Math.ceil(totalSec * sampleRate));
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = new FastRng(0x5f8c0de9);

  const arr =
    FACTORY_AUDIO_CONFIG.arrangements[storyboard.musicArrangement] ??
    FACTORY_AUDIO_CONFIG.arrangements.summit;
  const mode: ModeName = arr.mode || 'mixolydian';
  const moveMap = new Map<number, AnalyzedMove>(
    dossier.signatureMoves.map((m) => [m.moveIndex, m]),
  );

  let cueCount = 0;

  for (const w of windows) {
    const { scene, sceneIndex, startSec, durationSec } = w;

    // Crisp comic whip-pan whoosh on every scene transition (after scene 0)
    if (sceneIndex > 0) {
      mixWhoosh(left, right, sampleRate, Math.max(0, startSec - 0.04), 0.16, rng, 'up', 0.26);
      cueCount++;
    }

    if (scene.kind === 'cold_open_hook') {
      // Dramatic cold-open impact sting + sub drop
      mixImpactSlap(left, right, sampleRate, startSec + 0.06, rng, 0.5);
      mixTone(left, right, sampleRate, {
        startSec: startSec + 0.08,
        durSec: 0.4,
        freqHz: degreeToFreq(mode, 0, 7, 5),
        osc: 'fmBell',
        amp: 0.3,
        attackSec: 0.003,
        releaseSec: 0.32,
      });
      cueCount += 2;
      continue;
    }

    if (scene.kind === 'rules_micro_onboard') {
      // 3 crisp ascending card taps + glowing Set chime!
      const tapTimes = [0.35, 0.68, 1.0];
      tapTimes.forEach((dt, i) => {
        if (dt < durationSec) {
          mixTone(left, right, sampleRate, {
            startSec: startSec + dt,
            durSec: 0.08,
            freqHz: degreeToFreq('ionian', 0, [0, 2, 4][i], 5),
            osc: 'triangle',
            amp: 0.34,
            pan: (i - 1) * 0.28,
            attackSec: 0.002,
            releaseSec: 0.055,
          });
          cueCount++;
        }
      });
      // Set confirmation chime
      const chimeAt = startSec + Math.min(1.32, durationSec * 0.45);
      [0, 2, 4, 7].forEach((deg, idx) => {
        mixTone(left, right, sampleRate, {
          startSec: chimeAt + idx * 0.042,
          durSec: 0.25,
          freqHz: degreeToFreq('ionian', 0, deg, 5),
          osc: 'fmBell',
          amp: 0.26,
          pan: -0.24 + idx * 0.16,
        });
      });
      cueCount++;
      continue;
    }

    if (scene.kind === 'build_blueprint') {
      // Tactile cardstock card-slaps + synergy pipe glow chime
      const cardCount = Math.max(2, Math.min(4, scene.spotlightWeaponIds?.length ?? 3));
      for (let c = 0; c < cardCount; c++) {
        const at = startSec + 0.28 + c * 0.32;
        if (at >= w.endSec) break;
        mixSnare(left, right, sampleRate, at, rng, 0.14);
        mixTone(left, right, sampleRate, {
          startSec: at,
          durSec: 0.11,
          freqHz: degreeToFreq(mode, 0, c * 2, 5),
          osc: 'fmBell',
          amp: 0.24,
          pan: -0.3 + (c / Math.max(1, cardCount - 1)) * 0.6,
        });
        cueCount++;
      }
      // Synergy link lock-in chord
      const linkAt = startSec + Math.min(durationSec * 0.55, 1.85);
      [0, 4, 7].forEach((deg, i) => {
        mixTone(left, right, sampleRate, {
          startSec: linkAt + i * 0.05,
          durSec: 0.32,
          freqHz: degreeToFreq('lydian', 0, deg, 5),
          osc: 'fmBell',
          amp: 0.24,
        });
      });
      cueCount++;
      continue;
    }

    if (scene.kind === 'tactical_play' || scene.kind === 'climax_ko') {
      const move = scene.moveIndex !== undefined ? moveMap.get(scene.moveIndex) : undefined;
      const isClimax = scene.kind === 'climax_ko';

      // 1. Authentic 1-2-3 card taps using `move.pickOffsetsMs` compressed cleanly into buildup
      const rawPicks =
        move && move.pickOffsetsMs.length >= 3 ? move.pickOffsetsMs.slice(0, 3) : [0, 240, 480];
      const maxPick = Math.max(200, rawPicks[rawPicks.length - 1] ?? 480);
      const tapWindowSec = Math.min(1.1, durationSec * 0.22);
      const tapBaseSec = startSec + 0.22;

      rawPicks.forEach((ms, i) => {
        const tTap = tapBaseSec + (ms / maxPick) * tapWindowSec;
        if (tTap < w.endSec) {
          mixTone(left, right, sampleRate, {
            startSec: tTap,
            durSec: 0.085,
            freqHz: degreeToFreq(mode, 0, [0, 2, 4][i] ?? 4, 5),
            osc: 'triangle',
            amp: 0.34,
            pan: (i - 1) * 0.25,
            attackSec: 0.002,
            releaseSec: 0.055,
          });
          cueCount++;
        }
      });

      // 2. Freeze-frame record-stop whoosh + `!!` badge stamp chime
      const freezeAt = tapBaseSec + tapWindowSec + 0.14;
      if (scene.callout && freezeAt < w.endSec) {
        mixWhoosh(left, right, sampleRate, freezeAt, 0.24, rng, 'down', 0.34);
        mixTone(left, right, sampleRate, {
          startSec: freezeAt,
          durSec: 0.22,
          freqHz: 660,
          endFreqHz: 110,
          osc: 'saw',
          amp: 0.2,
          lpAlpha: 0.3,
        });
        // Crisp badge chime stamp
        mixTone(left, right, sampleRate, {
          startSec: freezeAt + 0.16,
          durSec: 0.28,
          freqHz: degreeToFreq('lydian', 0, 7, 5),
          osc: 'fmBell',
          amp: 0.34,
        });
        cueCount += 2;
      }

      // 3. Frame-locked cascade beats from `move.cascadeBeats` (or fallback burst)
      const cascadeStart = startSec + Math.min(durationSec * 0.48, freezeAt - startSec + 0.85);
      const beats = move?.cascadeBeats ?? [];
      if (beats.length > 0) {
        const maxBeatMs = Math.max(200, ...beats.map((b) => b.atMs));
        const cascadeSpanSec = Math.min(
          scene.useBulletTime ? 1.8 : 1.15,
          Math.max(0.45, w.endSec - cascadeStart - 0.55),
        );
        beats.slice(0, 14).forEach((beat, bIdx) => {
          const tBeat = cascadeStart + (beat.atMs / maxBeatMs) * cascadeSpanSec;
          if (tBeat < w.endSec - 0.05) {
            mixCascadeBeatSfx(left, right, sampleRate, tBeat, beat, bIdx, mode, rng);
            cueCount++;
          }
        });
      } else {
        // Fallback punchy Set + blast combo
        mixTone(left, right, sampleRate, {
          startSec: cascadeStart,
          durSec: 0.2,
          freqHz: degreeToFreq(mode, 0, 4, 5),
          osc: 'fmBell',
          amp: 0.34,
        });
        mixSubDrop(left, right, sampleRate, cascadeStart + 0.08, 0.32, 0.45);
        cueCount += 2;
      }

      // 4. Persona Impact Frame Slap!
      if (scene.useImpactFrame) {
        const impactAt = Math.min(
          w.endSec - 0.45,
          cascadeStart + (scene.useBulletTime ? 0.55 : 0.22),
        );
        if (impactAt > startSec) {
          mixImpactSlap(left, right, sampleRate, impactAt, rng, isClimax ? 0.64 : 0.5);
          cueCount++;
        }
      }

      // 5. Equation Waterfall rising multiplier ticks + golden slam
      if (scene.showEquationWaterfall) {
        const stepCount = Math.max(3, Math.min(5, move?.equationSteps.length ?? 4));
        const eqStart = Math.min(w.endSec - 0.9, cascadeStart + 0.35);
        for (let e = 0; e < stepCount; e++) {
          const tEq = eqStart + e * 0.14;
          if (tEq >= w.endSec - 0.15) break;
          const isFinal = e === stepCount - 1;
          mixTone(left, right, sampleRate, {
            startSec: tEq,
            durSec: isFinal ? 0.36 : 0.12,
            freqHz: degreeToFreq('lydian', 0, ladderDegree('lydian', e * 2), 5),
            osc: 'fmBell',
            amp: isFinal ? 0.38 : 0.22,
            pan: isFinal ? 0 : -0.25 + e * 0.14,
          });
          if (isFinal) {
            mixSubDrop(left, right, sampleRate, tEq, 0.28, 0.38);
          }
          cueCount++;
        }
      }

      // 6. Climax KO Heroic Fanfare!
      if (isClimax) {
        const koAt = Math.max(startSec + 0.5, w.endSec - 0.95);
        const fanfareNotes = [0, 2, 4, 6, 7, 9, 11];
        fanfareNotes.forEach((deg, idx) => {
          const tNote = koAt + idx * 0.068;
          if (tNote < w.endSec - 0.05) {
            mixTone(left, right, sampleRate, {
              startSec: tNote,
              durSec: idx === fanfareNotes.length - 1 ? 0.55 : 0.22,
              freqHz: degreeToFreq('lydian', 2, deg, 5),
              osc: idx % 2 === 0 ? 'fmBell' : 'pulse',
              duty: 0.25,
              amp: idx === fanfareNotes.length - 1 ? 0.36 : 0.25,
              pan: -0.3 + idx * 0.1,
              lpAlpha: 0.45,
            });
          }
        });
        mixCrash(left, right, sampleRate, koAt + 0.28, rng, 0.24);
        cueCount += 2;
      }
      continue;
    }

    if (scene.kind === 'damage_autopsy') {
      // DamageStory rising arpeggio + inflection chime + MVP crown ding!
      const steps = 8;
      const span = Math.min(durationSec * 0.55, 2.2);
      for (let i = 0; i < steps; i++) {
        const tArp = startSec + 0.35 + (i / steps) * span;
        if (tArp >= w.endSec - 0.2) break;
        mixTone(left, right, sampleRate, {
          startSec: tArp,
          durSec: 0.16,
          freqHz: degreeToFreq('lydian', 0, ladderDegree('lydian', i + 2), 4),
          osc: 'fmBell',
          amp: 0.2 + i * 0.018,
          pan: -0.35 + (i / steps) * 0.7,
        });
      }
      // Inflection pin chime + MVP crown ding
      const crownAt = startSec + Math.min(durationSec * 0.65, 2.65);
      if (crownAt < w.endSec - 0.2) {
        [0, 4, 7, 11].forEach((deg, idx) => {
          mixTone(left, right, sampleRate, {
            startSec: crownAt + idx * 0.045,
            durSec: 0.34,
            freqHz: degreeToFreq('lydian', 0, deg, 5),
            osc: 'fmBell',
            amp: 0.28,
          });
        });
      }
      cueCount += 2;
      continue;
    }

    if (scene.kind === 'outro_cta') {
      // Celebratory triad chord + crisp ticket-stamp thud
      const stampAt = startSec + 0.24;
      mixKick(left, right, sampleRate, stampAt, 0.32);
      [0, 2, 4, 7].forEach((deg, idx) => {
        mixTone(left, right, sampleRate, {
          startSec: stampAt + idx * 0.055,
          durSec: 0.48,
          freqHz: degreeToFreq('ionian', 0, deg, 5),
          osc: 'fmBell',
          amp: 0.26,
          pan: -0.25 + idx * 0.16,
        });
      });
      cueCount += 2;
    }
  }

  // Apply master SFX gain & gentle 10ms tail fade
  const fadeOutSamples = Math.max(1, Math.floor(0.05 * sampleRate));
  for (let i = 0; i < totalSamples; i++) {
    const tail = i > totalSamples - fadeOutSamples ? (totalSamples - i) / fadeOutSamples : 1;
    const g = sfxVolume * tail;
    left[i] *= g;
    right[i] *= g;
  }

  return { left, right, cueCount };
}

async function loadNodeFsAndPath(): Promise<{
  fs: { mkdir: (dir: string, opts?: { recursive?: boolean }) => Promise<string | undefined>; writeFile: (file: string, data: Uint8Array) => Promise<void> };
  path: { resolve: (...segments: string[]) => string };
}> {
  const fsMod = ['fs', 'promises'].join('/');
  const pathMod = ['pa', 'th'].join('');
  if (typeof require === 'function') {
    const dynamicRequire = require as (id: string) => unknown;
    return {
      fs: dynamicRequire(fsMod) as {
        mkdir: (dir: string, opts?: { recursive?: boolean }) => Promise<string | undefined>;
        writeFile: (file: string, data: Uint8Array) => Promise<void>;
      },
      path: dynamicRequire(pathMod) as { resolve: (...segments: string[]) => string },
    };
  }
  const nodeFs = 'node:' + fsMod;
  const nodePath = 'node:' + pathMod;
  const [fs, path] = await Promise.all([
    import(/* webpackIgnore: true */ nodeFs),
    import(/* webpackIgnore: true */ nodePath),
  ]);
  return { fs, path };
}

async function maybeWriteAudioStem(
  outDir: string,
  fileName: string,
  wavBytes: Uint8Array,
): Promise<string> {
  const { fs, path } = await loadNodeFsAndPath();
  await fs.mkdir(outDir, { recursive: true });
  const filePath = path.resolve(outDir, fileName);
  await fs.writeFile(filePath, wavBytes);
  return filePath;
}

/**
 * Synthesize both TrioEvo audio stems (48 kHz 16-bit stereo WAV):
 *  1. `musicAudioSrc` — Real TrioEvo melodies & biome/boss chord progressions with
 *     automatic `-9 dB` sidechain narration ducking under active voiceover.
 *  2. `sfxAudioSrc` — Frame-locked procedural TrioEvo SFX hits synced to exact
 *     scene transitions, card taps, freeze spotlights, cascades, impact frames,
 *     equation waterfalls, DamageStory curves, and KO fanfare.
 */
export async function synthesizeTrioEvoMusicAndSfx(
  dossier: MatchAnalysisDossier,
  storyboard: DirectorStoryboard,
  options: SynthesizeAudioStemsOptions = {},
): Promise<SynthesizedAudioStems> {
  const t0 = Date.now();
  const sampleRate = options.sampleRate ?? SYNTH_SAMPLE_RATE;
  const musicVolume = options.musicVolume ?? 0.78;
  const sfxVolume = options.sfxVolume ?? 0.9;
  const duckDb = options.duckDb ?? -9;
  const outputMode = options.outputMode ?? 'dataUri';

  const windows = computeSceneTimeline(storyboard);
  const duckingIntervals = computeVoiceIntervals(storyboard);

  // 1. Music stem + automatic sidechain ducking under voiceover
  const musicBuf = synthesizeMusicBuffer(dossier, storyboard, windows, sampleRate);
  applySidechainDucking(
    musicBuf.left,
    musicBuf.right,
    sampleRate,
    duckingIntervals,
    duckDb,
    musicVolume,
  );
  const musicWavBytes = encodeStereoFloatToWav(musicBuf.left, musicBuf.right, sampleRate);

  // 2. Frame-locked procedural SFX stem
  const sfxBuf = synthesizeSfxBuffer(dossier, storyboard, windows, sampleRate, sfxVolume);
  const sfxWavBytes = encodeStereoFloatToWav(sfxBuf.left, sfxBuf.right, sampleRate);

  let musicFilePath: string | undefined;
  let sfxFilePath: string | undefined;
  if (options.outDir) {
    [musicFilePath, sfxFilePath] = await Promise.all([
      maybeWriteAudioStem(options.outDir, 'music-bed.wav', musicWavBytes),
      maybeWriteAudioStem(options.outDir, 'sfx-stem.wav', sfxWavBytes),
    ]);
  }

  const musicAudioSrc =
    outputMode === 'filePath' && musicFilePath ? musicFilePath : wavBytesToDataUri(musicWavBytes);
  const sfxAudioSrc =
    outputMode === 'filePath' && sfxFilePath ? sfxFilePath : wavBytesToDataUri(sfxWavBytes);

  return {
    musicAudioSrc,
    sfxAudioSrc,
    musicWavBytes,
    sfxWavBytes,
    musicFilePath,
    sfxFilePath,
    durationSec: storyboard.totalDurationSec,
    sampleRate,
    duckingIntervals,
    sfxCueCount: sfxBuf.cueCount,
    synthMs: Date.now() - t0,
  };
}
