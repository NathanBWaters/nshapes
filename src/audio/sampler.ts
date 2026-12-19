/**
 * Single-pass OfflineAudioContext baked PCM sampler bank for all 28 drum hits
 * and all plucked (`s === 0`) instruments (multisampled across C3, C4, C5, C6).
 *
 * Works identically on Web (Chrome/Safari/Firefox) and native iOS/Android via
 * `react-native-audio-api`, slashing peak combat Web Audio nodes by ~80% while
 * preserving 100% live in-key harmony via `playbackRate` pitch-shifting.
 */
import { getIsAppActive } from '@/utils/appLifecycle';
import {
  chip, createDryWaveCache, registerLiveWarmHook, registerSamplerStatsHook,
  type Patch, type SamplerStats,
} from './chip';
import { getActiveAudioConfig, registerAudioEngineSync, type AudioConfig, type DrumConfig } from './config';
import { DRUM_IDS, estimateDrumDuration, renderDrumVoice, type DrumSink } from './drumRecipes';
import type { DrumId, InstrumentId } from './types';

/** 4 octave roots (C3, C4, C5, C6) keep every playable note within ±6 semitones (0.71x–1.41x rate). */
export const BAKED_ROOT_FREQS: readonly number[] = [130.8128, 261.6256, 523.2511, 1046.5023];
const SLOT_GAP_SEC = 0.025;
const MAX_INSTRUMENT_SLOT_SEC = 1.45;
const TRIM_THRESHOLD = 0.00015;
const MIN_SLICE_SAMPLES = 64;
const EDGE_FADE_SAMPLES = 32;
const REBAKE_DEBOUNCE_MS = 300;

export interface BakedDrum {
  id: DrumId;
  buffer: AudioBuffer;
  sig: string;
}

export interface BakedRootSample {
  rootFreq: number;
  buffer: AudioBuffer;
}

export interface BakedInstrument {
  id: InstrumentId;
  roots: BakedRootSample[];
  sig: string;
}

interface BakeSlot {
  kind: 'drum' | 'inst';
  id: string;
  rootFreq?: number;
  sig: string;
  startSec: number;
  durSec: number;
}

export const isBakeablePatch = (p: Patch | undefined | null): boolean => Boolean(p && p.s === 0);

/** Signature of drum synthesis fields (excludes `gain`/`enabled`/`space` so live slider edits stay instant). */
export const drumSynthSignature = (dc: DrumConfig): string =>
  `${dc.pitchStart}|${dc.pitchEnd}|${dc.toneDecay}|${dc.toneVol}|${dc.noiseVol}|${dc.noiseDur}|${dc.noiseFilter}|${dc.noiseSweepTo}|${dc.noiseType}|${dc.noiseShort ? 1 : 0}|${dc.fmRatio}|${dc.fmIndex}|${dc.fmDecay}`;

/** Signature of patch synthesis fields (excludes `vol`/`space` so gain & reverb tweaks never stall on rebake). */
export const patchSynthSignature = (p: Patch): string => {
  const lp = p.lp ? `${p.lp.hz},${p.lp.track ? 1 : 0},${p.lp.env ?? 0},${p.lp.decay ?? 0},${p.lp.q ?? 0.7}` : '';
  const fm = p.fm ? `${p.fm.ratio},${p.fm.index},${p.fm.decay}` : '';
  const parts = p.partials ? p.partials.map(([r, g]) => `${r}:${g}`).join(';') : '';
  return `${p.osc}|${p.duty ?? ''}|${p.detune ?? 0}|${p.a}|${p.d}|${p.s}|${p.r}|${p.vibrato ?? 0}|${lp}|${fm}|${parts}`;
};

/** Select the baked root whose pitch is closest in log2 space so `playbackRate` stays near 1.0x. */
export const pickClosestBakedRoot = (
  roots: readonly BakedRootSample[],
  targetFreq: number,
): { sample: BakedRootSample; rate: number } | null => {
  if (!roots.length || !Number.isFinite(targetFreq) || targetFreq <= 0) return null;
  let best = roots[0];
  let bestDist = Math.abs(Math.log2(targetFreq / best.rootFreq));
  for (let i = 1; i < roots.length; i++) {
    const d = Math.abs(Math.log2(targetFreq / roots[i].rootFreq));
    if (d < bestDist) { bestDist = d; best = roots[i]; }
  }
  const rate = targetFreq / best.rootFreq;
  if (!Number.isFinite(rate) || rate < 0.25 || rate > 4) return null;
  return { sample: best, rate };
};

const sliceAndTrimMono = (
  targetCtx: BaseAudioContext,
  source: Float32Array,
  sampleRate: number,
  startSample: number,
  endSample: number,
): AudioBuffer | null => {
  const s0 = Math.max(0, Math.min(source.length, startSample));
  const s1 = Math.max(s0, Math.min(source.length, endSample));
  if (s1 - s0 < MIN_SLICE_SAMPLES) return null;

  let lastAudible = s0 + MIN_SLICE_SAMPLES - 1;
  for (let i = s0; i < s1; i++) {
    const v = source[i];
    if (!Number.isFinite(v)) return null;
    if (Math.abs(v) >= TRIM_THRESHOLD) lastAudible = i;
  }
  const len = Math.min(s1 - s0, Math.max(MIN_SLICE_SAMPLES, lastAudible - s0 + EDGE_FADE_SAMPLES + 1));
  const buf = targetCtx.createBuffer(1, len, sampleRate);
  const out = buf.getChannelData(0);
  out.set(source.subarray(s0, s0 + len));

  // Smooth tail fade so trimmed or capped samples never step-click at release
  const fadeN = Math.min(EDGE_FADE_SAMPLES, len);
  if (Math.abs(out[len - 1]) > 0.0004) {
    for (let i = 0; i < fadeN; i++) {
      out[len - fadeN + i] *= (fadeN - 1 - i) / fadeN;
    }
  }
  return buf;
};

export class AudioSampler {
  private drums = new Map<DrumId, BakedDrum>();
  private instruments = new Map<InstrumentId, BakedInstrument>();
  private ready = false;
  private bypassed = false;
  private baking = false;
  private bakeGen = 0;
  private bakedForCtx: BaseAudioContext | null = null;
  private rebakeTimer: ReturnType<typeof setTimeout> | null = null;
  private bakedHits = 0;
  private liveFallbacks = 0;
  private bakeMs = 0;

  isReady(): boolean {
    return this.ready && !this.bypassed && (this.drums.size > 0 || this.instruments.size > 0);
  }

  isBypassed(): boolean { return this.bypassed; }

  setBypass(bypass: boolean): void {
    this.bypassed = bypass;
    if (bypass && this.rebakeTimer !== null) {
      clearTimeout(this.rebakeTimer);
      this.rebakeTimer = null;
    }
  }

  recordBakedHit(): void { this.bakedHits += 1; }
  recordLiveFallback(): void { this.liveFallbacks += 1; }

  getStats(): SamplerStats {
    return {
      ready: this.isReady(),
      bypassed: this.bypassed,
      bakedDrums: this.drums.size,
      bakedInstruments: this.instruments.size,
      bakedHits: this.bakedHits,
      liveFallbacks: this.liveFallbacks,
      bakeMs: this.bakeMs,
    };
  }

  getDrum(id: DrumId, dc: DrumConfig): BakedDrum | null {
    if (this.bypassed || !this.ready) return null;
    const hit = this.drums.get(id);
    if (!hit || hit.sig !== drumSynthSignature(dc)) return null;
    return hit;
  }

  getInstrument(id: InstrumentId, patch: Patch, freq: number): { sample: BakedRootSample; rate: number } | null {
    if (this.bypassed || !this.ready || !isBakeablePatch(patch)) return null;
    const hit = this.instruments.get(id);
    if (!hit || hit.sig !== patchSynthSignature(patch)) return null;
    return pickClosestBakedRoot(hit.roots, freq);
  }

  /**
   * Render all 28 drums + all plucked (`s === 0`) instrument octaves sequentially inside
   * ONE single `OfflineAudioContext` pass so Safari never hits concurrent-context caps.
   */
  async bake(targetCtx: BaseAudioContext, cfg: AudioConfig = getActiveAudioConfig()): Promise<boolean> {
    if (!targetCtx || typeof targetCtx.createBuffer !== 'function') return false;
    const liveSr = targetCtx.sampleRate;
    const bakeRate = liveSr >= 24000 && liveSr <= 48000 ? Math.round(liveSr) : 44100;
    const gen = ++this.bakeGen;
    this.baking = true;
    this.bakedForCtx = targetCtx;
    const t0 = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

    const slots: BakeSlot[] = [];
    let cursorSec = 0.01;

    // 1. Plan all 28 drum hits
    for (const id of DRUM_IDS) {
      const dc = cfg.drums.voices[id];
      if (!dc || !dc.enabled) continue;
      const durSec = estimateDrumDuration(id, dc);
      slots.push({ kind: 'drum', id, sig: drumSynthSignature(dc), startSec: cursorSec, durSec });
      cursorSec += durSec + SLOT_GAP_SEC;
    }

    // 2. Plan all plucked (`s === 0`) instruments across 4 octave roots
    const instIds = Object.keys(cfg.instruments) as InstrumentId[];
    for (const id of instIds) {
      const patch = cfg.instruments[id];
      if (!isBakeablePatch(patch)) continue;
      const sig = patchSynthSignature(patch);
      const durSec = Math.max(0.06, Math.min(MAX_INSTRUMENT_SLOT_SEC, patch.a + patch.d * 1.15 + 0.03));
      for (const rootFreq of BAKED_ROOT_FREQS) {
        slots.push({ kind: 'inst', id, rootFreq, sig, startSec: cursorSec, durSec });
        cursorSec += durSec + SLOT_GAP_SEC;
      }
    }

    const totalFrames = Math.ceil((cursorSec + 0.05) * bakeRate);
    const offline = chip.createOfflineContext(1, totalFrames, bakeRate);
    if (!offline) {
      this.baking = false;
      this.bakedForCtx = null;
      return false;
    }

    try {
      const waveCache = createDryWaveCache();
      const dest = offline.destination;

      const drySink: DrumSink = {
        play: (p, o) => {
          const r = chip.renderDryPatch(offline, waveCache, p, o, cfg);
          if (r) r.gain.connect(dest);
        },
        tone: (o) => {
          const r = chip.renderDryTone(offline, waveCache, o, cfg);
          if (r) r.gain.connect(dest);
        },
        noise: (o) => {
          const r = chip.renderDryNoise(offline, waveCache, o, true);
          if (r) r.gain.connect(dest);
        },
      };

      for (const slot of slots) {
        if (slot.kind === 'drum') {
          const id = slot.id as DrumId;
          const dc = cfg.drums.voices[id];
          if (!dc) continue;
          // Normalize gain to 1.0 in baked buffer; runtime multiplies by `vol * dc.gain`
          renderDrumVoice(drySink, id, { ...dc, gain: 1 }, slot.startSec, 1, id === 'cowbell' ? 'sfx' : 'music');
        } else {
          const id = slot.id as InstrumentId;
          const patch = cfg.instruments[id];
          if (!patch || !slot.rootFreq) continue;
          // Normalize patch.vol to 1.0 in baked buffer; runtime multiplies by `(o.vol ?? 1) * patch.vol`
          const unitPatch: Patch = { ...patch, vol: 1 };
          const r = chip.renderDryPatch(
            offline, waveCache, unitPatch,
            { freq: slot.rootFreq, at: slot.startSec, dur: Math.min(patch.d, slot.durSec), vol: 1 },
            cfg,
          );
          if (r) {
            // Smooth end fade if long chime exceeds MAX_INSTRUMENT_SLOT_SEC
            if (r.end > slot.startSec + slot.durSec - 0.01) {
              const fadeStart = Math.max(slot.startSec + patch.a + 0.01, slot.startSec + slot.durSec - 0.035);
              try { r.gain.gain.setTargetAtTime(0.0001, fadeStart, 0.009); } catch { /* ignore */ }
              for (const src of r.sources) { try { src.stop(slot.startSec + slot.durSec); } catch { /* ignore */ } }
            }
            r.gain.connect(dest);
          }
        }
      }

      const rendered = await offline.startRendering();
      if (this.bakeGen !== gen) return false;

      const pcm = rendered.getChannelData(0);
      const nextDrums = new Map<DrumId, BakedDrum>();
      const nextInsts = new Map<InstrumentId, BakedInstrument>();

      for (const slot of slots) {
        const s0 = Math.floor(slot.startSec * bakeRate);
        const s1 = Math.min(pcm.length, Math.ceil((slot.startSec + slot.durSec) * bakeRate));
        const buf = sliceAndTrimMono(targetCtx, pcm, bakeRate, s0, s1);
        if (!buf) continue;
        if (slot.kind === 'drum') {
          const id = slot.id as DrumId;
          nextDrums.set(id, { id, buffer: buf, sig: slot.sig });
        } else if (slot.rootFreq) {
          const id = slot.id as InstrumentId;
          let entry = nextInsts.get(id);
          if (!entry) { entry = { id, roots: [], sig: slot.sig }; nextInsts.set(id, entry); }
          entry.roots.push({ rootFreq: slot.rootFreq, buffer: buf });
        }
      }

      this.drums = nextDrums;
      this.instruments = nextInsts;
      this.bakedForCtx = targetCtx;
      this.ready = nextDrums.size > 0 || nextInsts.size > 0;
      const t1 = typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
      this.bakeMs = Math.round((t1 - t0) * 10) / 10;
      return this.ready;
    } catch {
      if (this.bakeGen === gen && !this.ready) this.bakedForCtx = null;
      return false;
    } finally {
      if (this.bakeGen === gen) this.baking = false;
    }
  }

  /** Lazily trigger one single-pass bake once the live AudioContext finishes warmup. */
  warmForLiveContext(ctx: AudioContext): void {
    if (this.bypassed || !getIsAppActive() || ctx.state !== 'running') return;
    if (this.bakedForCtx === ctx && (this.ready || this.baking)) return;
    void this.bake(ctx, getActiveAudioConfig());
  }

  /** Immediately evict edited drum/instrument entries when Audio Studio or config changes, then debounce rebake. */
  onConfigChange(cfg: AudioConfig): void {
    if (!this.ready && this.drums.size === 0 && this.instruments.size === 0) return;
    let dirty = false;
    for (const [id, baked] of this.drums) {
      const dc = cfg.drums.voices[id];
      if (!dc || !dc.enabled || drumSynthSignature(dc) !== baked.sig) {
        this.drums.delete(id);
        dirty = true;
      }
    }
    for (const [id, baked] of this.instruments) {
      const patch = cfg.instruments[id];
      if (!isBakeablePatch(patch) || patchSynthSignature(patch) !== baked.sig) {
        this.instruments.delete(id);
        dirty = true;
      }
    }
    if (!dirty || this.bypassed || !getIsAppActive()) return;
    const live = chip.liveContext;
    if (!live || live.state !== 'running') return;
    if (this.rebakeTimer !== null) clearTimeout(this.rebakeTimer);
    this.rebakeTimer = setTimeout(() => {
      this.rebakeTimer = null;
      if (!this.bypassed && getIsAppActive() && chip.liveContext === live && live.state === 'running') {
        void this.bake(live, getActiveAudioConfig());
      }
    }, REBAKE_DEBOUNCE_MS);
    (this.rebakeTimer as unknown as { unref?: () => void })?.unref?.();
  }

  reset(): void {
    this.bakeGen += 1;
    this.baking = false;
    this.ready = false;
    this.bypassed = false;
    this.bakedForCtx = null;
    this.drums.clear();
    this.instruments.clear();
    this.bakedHits = 0;
    this.liveFallbacks = 0;
    this.bakeMs = 0;
    if (this.rebakeTimer !== null) {
      clearTimeout(this.rebakeTimer);
      this.rebakeTimer = null;
    }
  }
}

export const audioSampler = new AudioSampler();

registerLiveWarmHook((ctx) => { audioSampler.warmForLiveContext(ctx); });
registerSamplerStatsHook(() => audioSampler.getStats());
registerAudioEngineSync((cfg) => { audioSampler.onConfigChange(cfg); });
