/**
 * Low-priority procedural biome ambience bed.
 *
 * Sakurai Ep. #202 ("Balancing Ambient Sound"):
 *   - Sits at the lowest priority (-20 dB base via chip.ambienceBus, ducked -12 dB under Tier S/A SFX).
 *   - Eliminates sterile digital vacuum silence on screens & when Music is muted alone.
 *   - Zero per-frame JS allocations / zero setInterval loops: runs on looped Web Audio
 *     buffers inside chip's single AudioContext gateway.
 *   - Suspends/stops cleanly on app background (appLifecycle.ts) or when BOTH Music & SFX are OFF.
 */
import { getIsAppActive } from '@/utils/appLifecycle';
import { chip } from './chip';
import { getActiveAudioConfig, registerAudioEngineSync } from './config';
import { audioFlags } from './settings';
import type { AmbienceBiome, AmbienceKind } from './types';

export type { AmbienceBiome, AmbienceKind };

interface AmbienceSpec {
  kind: AmbienceKind;
  label: string;
  filterType: BiquadFilterType;
  filterHz: number;
  filterQ: number;
  lfoHz: number;
  lfoDepth: number;
  gain: number;
  crackle?: boolean;
}

const AMBIENCE_PROFILES: Record<AmbienceKind, AmbienceSpec> = {
  meadowAir: {
    kind: 'meadowAir',
    label: 'Meadow Rustle',
    filterType: 'bandpass',
    filterHz: 620,
    filterQ: 0.9,
    lfoHz: 0.16,
    lfoDepth: 0.22,
    gain: 0.72,
  },
  woodlandBreeze: {
    kind: 'woodlandBreeze',
    label: 'Woodland Breeze',
    filterType: 'bandpass',
    filterHz: 460,
    filterQ: 1.4,
    lfoHz: 0.12,
    lfoDepth: 0.3,
    gain: 0.78,
  },
  campfire: {
    kind: 'campfire',
    label: 'Campfire Crackle',
    filterType: 'lowpass',
    filterHz: 320,
    filterQ: 0.7,
    lfoHz: 0.24,
    lfoDepth: 0.18,
    gain: 0.7,
    crackle: true,
  },
  mountainWind: {
    kind: 'mountainWind',
    label: 'High-Altitude Wind',
    filterType: 'bandpass',
    filterHz: 940,
    filterQ: 2.1,
    lfoHz: 0.21,
    lfoDepth: 0.34,
    gain: 0.68,
  },
};

export const biomeToAmbienceKind = (biome: string): AmbienceKind => {
  const map = getActiveAudioConfig().ambience.biomeMap as Record<string, AmbienceKind>;
  if (biome in map) return map[biome];
  switch (biome) {
    case 'woods':
    case 'story':
      return 'woodlandBreeze';
    case 'camp':
    case 'canyon':
      return 'campfire';
    case 'peaks':
    case 'summit':
    case 'boss':
      return 'mountainWind';
    case 'meadow':
    case 'map':
    case 'title':
    default:
      return 'meadowAir';
  }
};

interface ActiveBed {
  ctx: BaseAudioContext;
  kind: AmbienceKind;
  hasCrackle: boolean;
  filter: BiquadFilterNode;
  outGain: GainNode;
  lfo: OscillatorNode;
  lfoDepth: GainNode;
  crackleFilter?: BiquadFilterNode;
  crackleGain?: GainNode;
  sources: AudioScheduledSourceNode[];
  nodes: AudioNode[];
}

class BiomeAmbience {
  private requestedBiome: AmbienceBiome | null = null;
  private active: ActiveBed | null = null;
  private fadingBeds = new Set<{ sources: AudioScheduledSourceNode[]; disconnectAll: () => void }>();
  private pinkCache = new WeakMap<BaseAudioContext, AudioBuffer>();
  private crackleCache = new WeakMap<BaseAudioContext, AudioBuffer>();

  get biome(): AmbienceBiome | null {
    return this.requestedBiome;
  }

  get isPlaying(): boolean {
    return this.active !== null;
  }

  get activeKind(): AmbienceKind | null {
    return this.active?.kind ?? null;
  }

  /** Set the desired biome ambient bed (starts immediately when audio & app are active). */
  setBiome(biome: AmbienceBiome | string | null): void {
    if (!biome) {
      this.stop();
      return;
    }
    const normalized = (
      ['meadow', 'woods', 'camp', 'canyon', 'peaks', 'summit', 'boss', 'title', 'story', 'map'].includes(biome)
        ? biome
        : 'meadow'
    ) as AmbienceBiome;
    this.requestedBiome = normalized;
    this.sync();
  }

  /** Stop and clear the ambient bed. */
  stop(): void {
    this.requestedBiome = null;
    this.teardown();
  }

  /**
   * Synchronously stop and disconnect active + fading ambience beds prior to
   * AudioContext suspension (app backgrounding or full audio mute) so frozen
   * graphs never leak old nodes or double-play on resume.
   */
  suspend(): void {
    this.teardown({ immediate: true });
  }

  /**
   * Re-evaluate whether ambience should run:
   * - Stops whenever app is backgrounded OR BOTH music & sfx are OFF.
   * - Stays alive as a quiet organic bed if Music is OFF while SFX is ON!
   */
  sync(): void {
    const ambCfg = getActiveAudioConfig().ambience;
    if (!this.requestedBiome || !getIsAppActive() || (!audioFlags.music && !audioFlags.sfx) || !ambCfg.enabled) {
      this.teardown({ immediate: !getIsAppActive() });
      return;
    }
    if (!chip.ctx || !chip.ambienceBus) return;
    // Never start continuous looping ambient beds during offline bounce renders
    if (chip.isOffline || (chip.liveContext && chip.ctx !== chip.liveContext)) return;
    // Wait until a suspended live AudioContext finishes resuming before starting a fresh bed
    if (chip.liveContext && chip.ctx === chip.liveContext && chip.liveContext.state !== 'running') {
      return;
    }
    const kind = biomeToAmbienceKind(this.requestedBiome);
    const prof = ambCfg.profiles[kind];
    if (!prof || !prof.enabled) {
      this.teardown();
      return;
    }
    if (
      this.active &&
      this.active.ctx === chip.ctx &&
      this.active.kind === kind &&
      this.active.hasCrackle === Boolean(prof.crackle)
    ) {
      // Update live AudioParams only when changed to avoid biquad filter resets on repeated gesture syncs
      if (this.active.filter.type !== prof.filterType) this.active.filter.type = prof.filterType;
      if (this.active.filter.frequency.value !== prof.filterHz) this.active.filter.frequency.value = prof.filterHz;
      if (this.active.filter.Q.value !== prof.filterQ) this.active.filter.Q.value = prof.filterQ;
      if (this.active.outGain.gain.value !== prof.gain) this.active.outGain.gain.value = prof.gain;
      if (this.active.lfo.frequency.value !== prof.lfoHz) this.active.lfo.frequency.value = prof.lfoHz;
      const targetLfoDepth = prof.gain * prof.lfoDepth;
      if (this.active.lfoDepth.gain.value !== targetLfoDepth) this.active.lfoDepth.gain.value = targetLfoDepth;
      if (this.active.crackleFilter && this.active.crackleFilter.frequency.value !== prof.crackleHz) {
        this.active.crackleFilter.frequency.value = prof.crackleHz;
      }
      if (this.active.crackleGain && this.active.crackleGain.gain.value !== prof.crackleGain) {
        this.active.crackleGain.gain.value = prof.crackleGain;
      }
      return;
    }
    this.teardown();
    this.startBed(chip.ctx, chip.ambienceBus, kind);
  }

  private getPinkBuffer(ctx: BaseAudioContext): AudioBuffer {
    const hit = this.pinkCache.get(ctx);
    if (hit) return hit;
    const len = Math.max(1024, Math.floor(ctx.sampleRate * 3));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x1a2b3c4d;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x80000000 - 1;
    };
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = rand();
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    }
    // Crossfade loop seam (last 256 samples blended toward start) so looping is click-free
    const seam = Math.min(256, Math.floor(len / 8));
    for (let i = 0; i < seam; i++) {
      const k = i / seam;
      data[len - seam + i] = data[len - seam + i] * (1 - k) + data[i] * k;
    }
    this.pinkCache.set(ctx, buf);
    return buf;
  }

  private getCrackleBuffer(ctx: BaseAudioContext): AudioBuffer {
    const hit = this.crackleCache.get(ctx);
    if (hit) return hit;
    const len = Math.max(1024, Math.floor(ctx.sampleRate * 4));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    // Bake sparse short ember pops right into the looped buffer (zero JS timers!)
    const pops = 26;
    for (let p = 0; p < pops; p++) {
      const start = Math.floor(rand() * Math.max(1, len - 240));
      const popLen = 30 + Math.floor(rand() * 90);
      const amp = 0.25 + rand() * 0.55;
      for (let j = 0; j < popLen && start + j < len; j++) {
        const env = Math.pow(1 - j / popLen, 2.5);
        data[start + j] += (rand() * 2 - 1) * amp * env;
      }
    }
    this.crackleCache.set(ctx, buf);
    return buf;
  }

  private startBed(ctx: BaseAudioContext, dest: GainNode, kind: AmbienceKind) {
    const spec = getActiveAudioConfig().ambience.profiles[kind] ?? AMBIENCE_PROFILES[kind];
    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [];
    try {
      const bed = ctx.createBufferSource();
      bed.buffer = this.getPinkBuffer(ctx);
      bed.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = spec.filterType;
      filter.frequency.value = spec.filterHz;
      filter.Q.value = spec.filterQ;

      const outGain = ctx.createGain();
      outGain.gain.value = spec.gain;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = spec.lfoHz;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = spec.gain * spec.lfoDepth;
      lfo.connect(lfoDepth).connect(outGain.gain);

      bed.connect(filter).connect(outGain).connect(dest);
      nodes.push(bed, filter, outGain, lfo, lfoDepth);
      bed.start(ctx.currentTime);
      sources.push(bed);
      lfo.start(ctx.currentTime);
      sources.push(lfo);

      let crackleFilter: BiquadFilterNode | undefined;
      let crackleGain: GainNode | undefined;
      if (spec.crackle) {
        const crackleSrc = ctx.createBufferSource();
        crackleSrc.buffer = this.getCrackleBuffer(ctx);
        crackleSrc.loop = true;
        crackleFilter = ctx.createBiquadFilter();
        crackleFilter.type = 'bandpass';
        crackleFilter.frequency.value = 'crackleHz' in spec ? spec.crackleHz : 2800;
        crackleFilter.Q.value = 1.6;
        crackleGain = ctx.createGain();
        crackleGain.gain.value = 'crackleGain' in spec ? spec.crackleGain : 0.45;
        nodes.push(crackleSrc, crackleFilter, crackleGain);
        crackleSrc.connect(crackleFilter).connect(crackleGain).connect(dest);
        crackleSrc.start(ctx.currentTime);
        sources.push(crackleSrc);
      }

      this.active = {
        ctx,
        kind,
        hasCrackle: Boolean(spec.crackle),
        filter,
        outGain,
        lfo,
        lfoDepth,
        crackleFilter,
        crackleGain,
        sources,
        nodes,
      };
    } catch {
      // Stop and disconnect any partially constructed/started local sources & nodes
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* ignore */
        }
      }
      for (const n of nodes) {
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
      this.teardown();
    }
  }

  private teardown(options?: { immediate?: boolean }) {
    const immediate = Boolean(options?.immediate);
    if (immediate && this.fadingBeds.size > 0) {
      for (const fading of Array.from(this.fadingBeds)) {
        this.fadingBeds.delete(fading);
        for (const s of fading.sources) {
          try {
            if ('onended' in s) s.onended = null;
          } catch {
            /* ignore */
          }
          try {
            s.stop();
          } catch {
            /* already stopped */
          }
        }
        fading.disconnectAll();
      }
    }
    if (!this.active) return;
    const { ctx, outGain, lfoDepth, crackleGain, sources, nodes } = this.active;
    this.active = null;
    let disconnected = false;
    const disconnectAll = () => {
      if (disconnected) return;
      disconnected = true;
      for (const n of nodes) {
        try {
          if (typeof (n as { disconnect?: () => void }).disconnect === 'function') {
            (n as { disconnect: () => void }).disconnect();
          }
        } catch {
          /* ignore */
        }
      }
    };

    const isLive = !immediate && ctx.state === 'running' && typeof ctx.currentTime === 'number';
    if (isLive && typeof outGain.gain.linearRampToValueAtTime === 'function') {
      const now = ctx.currentTime;
      const fadeSec = 0.02;
      const stopAt = now + 0.025;
      const rampZero = (param: AudioParam) => {
        try {
          param.cancelScheduledValues(now);
          param.setValueAtTime(param.value, now);
          param.linearRampToValueAtTime(0, now + fadeSec);
        } catch {
          /* ignore */
        }
      };
      rampZero(outGain.gain);
      rampZero(lfoDepth.gain);
      if (crackleGain) rampZero(crackleGain.gain);

      const fadingEntry = { sources, disconnectAll };
      const finishFade = () => {
        this.fadingBeds.delete(fadingEntry);
        disconnectAll();
      };

      let armedCleanup = false;
      for (const s of sources) {
        if (!armedCleanup && 'onended' in s) {
          armedCleanup = true;
          try {
            s.onended = finishFade;
          } catch {
            /* ignore */
          }
        }
        try {
          s.stop(stopAt);
        } catch {
          try {
            s.stop();
          } catch {
            /* already stopped */
          }
        }
      }
      if (armedCleanup) {
        this.fadingBeds.add(fadingEntry);
      } else {
        disconnectAll();
      }
      return;
    }

    for (const s of sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    disconnectAll();
  }
}

export const ambience = new BiomeAmbience();

registerAudioEngineSync(() => {
  ambience.sync();
});
