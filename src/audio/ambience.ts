/**
 * Low-priority procedural biome ambience bed (-20 dB base, ducked -12 dB under Tier S/A SFX).
 * Zero per-frame JS allocations / zero setInterval loops: runs on looped Web Audio buffers inside chip.
 */
import { getIsAppActive } from '@/utils/appLifecycle';
import { chip } from './chip';
import { FACTORY_AUDIO_CONFIG, getActiveAudioConfig, registerAudioEngineSync } from './config';
import { audioFlags } from './settings';
import type { AmbienceBiome, AmbienceKind } from './types';

export type { AmbienceBiome, AmbienceKind };

const VALID_BIOMES = new Set<string>(Object.keys(FACTORY_AUDIO_CONFIG.ambience.biomeMap));

export const biomeToAmbienceKind = (biome: string): AmbienceKind => {
  const map = getActiveAudioConfig().ambience.biomeMap as Record<string, AmbienceKind>;
  return map[biome] ?? (FACTORY_AUDIO_CONFIG.ambience.biomeMap as Record<string, AmbienceKind>)[biome] ?? 'meadowAir';
};

interface ActiveBed {
  ctx: BaseAudioContext; kind: AmbienceKind; hasCrackle: boolean;
  filter: BiquadFilterNode; outGain: GainNode; lfo: OscillatorNode; lfoDepth: GainNode;
  crackleFilter?: BiquadFilterNode; crackleGain?: GainNode;
  sources: AudioScheduledSourceNode[]; nodes: AudioNode[];
}

const stopSources = (sources: AudioScheduledSourceNode[], clearOnEnded = false) => {
  for (const s of sources) {
    if (clearOnEnded) { try { if ('onended' in s) s.onended = null; } catch { /* ignore */ } }
    try { s.stop(); } catch { /* already stopped */ }
  }
};

const disconnectNodes = (nodes: AudioNode[]) => {
  for (const n of nodes) {
    try { if (typeof (n as { disconnect?: () => void }).disconnect === 'function') (n as { disconnect: () => void }).disconnect(); } catch { /* ignore */ }
  }
};

const setIf = (param: AudioParam | undefined, val: number) => { if (param && param.value !== val) param.value = val; };

const getCachedBuffer = (
  cache: WeakMap<BaseAudioContext, AudioBuffer>, ctx: BaseAudioContext, secs: number, fill: (data: Float32Array, len: number) => void
): AudioBuffer => {
  const hit = cache.get(ctx);
  if (hit) return hit;
  const len = Math.max(1024, Math.floor(ctx.sampleRate * secs));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  fill(buf.getChannelData(0), len);
  cache.set(ctx, buf);
  return buf;
};

class BiomeAmbience {
  private requestedBiome: AmbienceBiome | null = null;
  private active: ActiveBed | null = null;
  private fadingBeds = new Set<{ sources: AudioScheduledSourceNode[]; disconnectAll: () => void }>();
  private pinkCache = new WeakMap<BaseAudioContext, AudioBuffer>();
  private crackleCache = new WeakMap<BaseAudioContext, AudioBuffer>();

  get biome(): AmbienceBiome | null { return this.requestedBiome; }
  get isPlaying(): boolean { return this.active !== null; }
  get activeKind(): AmbienceKind | null { return this.active?.kind ?? null; }

  setBiome(biome: AmbienceBiome | string | null): void {
    if (!biome) { this.stop(); return; }
    this.requestedBiome = (VALID_BIOMES.has(biome) ? biome : 'meadow') as AmbienceBiome;
    this.sync();
  }
  stop(): void { this.requestedBiome = null; this.teardown(); }
  suspend(): void { this.teardown({ immediate: true }); }

  sync(): void {
    const ambCfg = getActiveAudioConfig().ambience;
    if (!this.requestedBiome || !getIsAppActive() || (!audioFlags.music && !audioFlags.sfx) || !ambCfg.enabled) {
      this.teardown({ immediate: !getIsAppActive() });
      return;
    }
    if (!chip.ctx || !chip.ambienceBus || chip.isOffline || (chip.liveContext && chip.ctx !== chip.liveContext)) return;
    if (chip.liveContext && chip.ctx === chip.liveContext && chip.liveContext.state !== 'running') return;

    const kind = biomeToAmbienceKind(this.requestedBiome);
    const prof = ambCfg.profiles[kind];
    if (!prof || !prof.enabled) { this.teardown(); return; }
    if (this.active && this.active.ctx === chip.ctx && this.active.kind === kind && this.active.hasCrackle === Boolean(prof.crackle)) {
      if (this.active.filter.type !== prof.filterType) this.active.filter.type = prof.filterType;
      setIf(this.active.filter.frequency, prof.filterHz); setIf(this.active.filter.Q, prof.filterQ);
      setIf(this.active.outGain.gain, prof.gain); setIf(this.active.lfo.frequency, prof.lfoHz);
      setIf(this.active.lfoDepth.gain, prof.gain * prof.lfoDepth);
      setIf(this.active.crackleFilter?.frequency, prof.crackleHz); setIf(this.active.crackleGain?.gain, prof.crackleGain);
      return;
    }
    this.teardown();
    this.startBed(chip.ctx, chip.ambienceBus, kind);
  }

  private getPinkBuffer(ctx: BaseAudioContext): AudioBuffer {
    return getCachedBuffer(this.pinkCache, ctx, 3, (data, len) => {
      let seed = 0x1a2b3c4d; let b0 = 0; let b1 = 0; let b2 = 0;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const w = seed / 0x80000000 - 1;
        b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
        data[i] = (b0 + b1 + b2 + w * 0.1848) * 0.14;
      }
      const seam = Math.min(256, Math.floor(len / 8));
      for (let i = 0; i < seam; i++) { const k = i / seam; data[len - seam + i] = data[len - seam + i] * (1 - k) + data[i] * k; }
    });
  }

  private getCrackleBuffer(ctx: BaseAudioContext): AudioBuffer {
    return getCachedBuffer(this.crackleCache, ctx, 4, (data, len) => {
      let seed = 0x9e3779b9;
      const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0xffffffff);
      for (let p = 0; p < 26; p++) {
        const start = Math.floor(rand() * Math.max(1, len - 240));
        const popLen = 30 + Math.floor(rand() * 90);
        const amp = 0.25 + rand() * 0.55;
        for (let j = 0; j < popLen && start + j < len; j++) data[start + j] += (rand() * 2 - 1) * amp * Math.pow(1 - j / popLen, 2.5);
      }
    });
  }

  private startBed(ctx: BaseAudioContext, dest: GainNode, kind: AmbienceKind) {
    const spec = getActiveAudioConfig().ambience.profiles[kind] ?? FACTORY_AUDIO_CONFIG.ambience.profiles[kind];
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    const mkFilter = (type: BiquadFilterType, hz: number, q: number) => {
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f;
    };
    const mkGain = (val: number) => { const g = ctx.createGain(); g.gain.value = val; return g; };
    const mkLoop = (buf: AudioBuffer) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; };
    try {
      const bed = mkLoop(this.getPinkBuffer(ctx));
      const filter = mkFilter(spec.filterType, spec.filterHz, spec.filterQ);
      const outGain = mkGain(spec.gain);
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = spec.lfoHz;
      const lfoDepth = mkGain(spec.gain * spec.lfoDepth);
      lfo.connect(lfoDepth).connect(outGain.gain);
      bed.connect(filter).connect(outGain).connect(dest);
      nodes.push(bed, filter, outGain, lfo, lfoDepth);
      bed.start(ctx.currentTime); lfo.start(ctx.currentTime);
      sources.push(bed, lfo);

      let crackleFilter: BiquadFilterNode | undefined;
      let crackleGain: GainNode | undefined;
      if (spec.crackle) {
        const crackleSrc = mkLoop(this.getCrackleBuffer(ctx));
        crackleFilter = mkFilter('bandpass', spec.crackleHz ?? 2800, 1.6);
        crackleGain = mkGain(spec.crackleGain ?? 0.45);
        nodes.push(crackleSrc, crackleFilter, crackleGain);
        crackleSrc.connect(crackleFilter).connect(crackleGain).connect(dest);
        crackleSrc.start(ctx.currentTime);
        sources.push(crackleSrc);
      }
      this.active = { ctx, kind, hasCrackle: Boolean(spec.crackle), filter, outGain, lfo, lfoDepth, crackleFilter, crackleGain, sources, nodes };
      chip.cancelIdleSuspend();
    } catch {
      stopSources(sources); disconnectNodes(nodes); this.teardown();
    }
  }

  private teardown(options?: { immediate?: boolean }) {
    const immediate = Boolean(options?.immediate);
    if (immediate && this.fadingBeds.size > 0) {
      for (const f of Array.from(this.fadingBeds)) { this.fadingBeds.delete(f); stopSources(f.sources, true); f.disconnectAll(); }
    }
    if (!this.active) return;
    const { ctx, outGain, lfoDepth, crackleGain, sources, nodes } = this.active;
    this.active = null;
    let disconnected = false;
    const disconnectAll = () => { if (!disconnected) { disconnected = true; disconnectNodes(nodes); } };

    if (!immediate && ctx.state === 'running' && typeof ctx.currentTime === 'number' && typeof outGain.gain.linearRampToValueAtTime === 'function') {
      const now = ctx.currentTime;
      for (const p of [outGain.gain, lfoDepth.gain, crackleGain?.gain]) {
        if (p) { try { p.cancelScheduledValues(now); p.setValueAtTime(p.value, now); p.linearRampToValueAtTime(0, now + 0.02); } catch { /* ignore */ } }
      }
      const entry = { sources, disconnectAll };
      const finish = () => { this.fadingBeds.delete(entry); disconnectAll(); };
      let armed = false;
      for (const s of sources) {
        if (!armed && 'onended' in s) { armed = true; try { s.onended = finish; } catch { /* ignore */ } }
        try { s.stop(now + 0.025); } catch { try { s.stop(); } catch { /* already stopped */ } }
      }
      if (armed) this.fadingBeds.add(entry); else disconnectAll();
      if (getIsAppActive()) chip.scheduleIdleSuspend();
      return;
    }
    stopSources(sources);
    disconnectAll();
    if (!immediate && getIsAppActive()) chip.scheduleIdleSuspend();
  }
}

export const ambience = new BiomeAmbience();

registerAudioEngineSync(() => { ambience.sync(); });
