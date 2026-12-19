/**
 * Pure drum synthesis recipes shared by live `instruments.ts` playback and
 * single-pass `OfflineAudioContext` baking in `sampler.ts` (zero duplication).
 */
import type { Bus, Duty, Patch, SfxTier, Space } from './chip';
import type { DrumConfig } from './defaults';
import type { DrumId } from './types';

export const DRUM_IDS: readonly DrumId[] = [
  'kick', 'snare', 'hat', 'openHat', 'clap', 'shaker', 'tamb', 'cowbell', 'woodblock', 'woodblockLo',
  'rim', 'sleigh', 'tick', 'crash', 'ride', 'timpani', 'taiko', 'tom', 'crackle', 'thud', 'chain', 'anvil',
  'impactCrack', 'impactPunch', 'synthKick', 'gatedSnare', 'synthTom', 'brushSnare',
];

export interface DrumSink {
  play: (
    p: Patch,
    o: {
      freq: number; at: number; dur: number; vol?: number; pan?: number; bus?: Bus;
      space?: Space; tier?: SfxTier; slideTo?: number; soft?: boolean;
    }
  ) => void;
  tone: (o: {
    voice: 'pulse1' | 'pulse2' | 'wave'; freq: number; at: number; dur: number; vol?: number;
    duty?: Duty; decay?: number; bus?: Bus; space?: Space; pan?: number; soft?: boolean; tier?: SfxTier;
  }) => void;
  noise: (o: {
    at: number; dur: number; vol?: number; short?: boolean; bus?: Bus; space?: Space;
    tier?: SfxTier; pan?: number; filter?: number; sweepTo?: number;
    type?: 'bandpass' | 'highpass' | 'lowpass'; attack?: number; soft?: boolean;
  }) => void;
}

export const DRUM_SINE: Patch = { osc: 'sine', a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
export const DRUM_WARM_BASS: Patch = { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 520 }, a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
export const DRUM_CRACK_SLAP: Patch = { osc: 'triangle', a: 0.0005, d: 0.022, s: 0, r: 0.005, vol: 0.9, space: 'dry' };
export const DRUM_PUNCH_BODY: Patch = { osc: 'triangle', partials: [[2, 0.35]], lp: { hz: 920 }, a: 0.001, d: 0.05, s: 0, r: 0.008, vol: 0.95, space: 'dry' };

/** Canonical output space for a drum hit when routed through a single baked buffer. */
export const resolveDrumSpace = (id: DrumId, dc: DrumConfig, bus: Bus, space?: Space): Space | undefined => {
  const sp: Space | undefined = space !== undefined ? space : dc.space !== 'default' ? dc.space : undefined;
  const sfxOr = (musicSp: Space): Space => sp ?? (bus === 'sfx' ? 'sfxRoom' : musicSp);
  switch (id) {
    case 'impactCrack': case 'impactPunch': case 'kick': case 'synthKick': case 'thud':
    case 'woodblock': case 'woodblockLo': case 'rim': case 'tick':
      return sp ?? 'dry';
    case 'timpani': case 'gatedSnare': case 'crash':
      return sfxOr('hall');
    case 'taiko': case 'clap': case 'sleigh': case 'anvil':
      return sfxOr('room');
    case 'brushSnare':
      return sp ?? 'room';
    case 'synthTom':
      return sp ?? 'hall';
    default:
      return sp;
  }
};

/** Exact safe offline render window (seconds) for one drum hit. */
export const estimateDrumDuration = (id: DrumId, dc: DrumConfig): number => {
  const toneEnd = dc.pitchStart > 0 && dc.toneVol > 0 ? dc.toneDecay * 1.15 + 0.04 : 0;
  const noiseEnd = dc.noiseVol > 0 ? dc.noiseDur + 0.04 : 0;
  let extra = 0;
  if (id === 'clap') extra = 0.025;
  else if (id === 'tamb') extra = 0.035;
  else if (id === 'sleigh') extra = 0.025;
  else if (id === 'chain') extra = 0.06;
  else if (id === 'crackle') extra = 0.095;
  else if (id === 'gatedSnare') extra = 0.015;
  else if (id === 'impactPunch') return Math.max(0.05, Math.min(0.28, dc.toneDecay * 1.2 + 0.04));
  return Math.max(0.05, Math.min(1.6, Math.max(toneEnd, noiseEnd) + extra));
};

export const renderImpactPunchVoice = (
  sink: DrumSink,
  dc: DrumConfig,
  at: number,
  vol = 1,
  opts: { durMs?: number; bus?: Bus; pan?: number; tier?: SfxTier; soft?: boolean; space?: Space } = {}
): void => {
  if (!dc.enabled || dc.gain <= 0) return;
  const durSec = Math.max(0.02, Math.min(0.25, ((opts.durMs ?? 48) / 1000) * (dc.toneDecay / 0.048)));
  sink.play({ ...DRUM_PUNCH_BODY, d: durSec, vol: dc.toneVol }, {
    freq: dc.pitchStart, slideTo: dc.pitchEnd > 0 ? dc.pitchEnd : undefined, at, dur: durSec,
    vol: vol * dc.gain, bus: opts.bus ?? 'sfx', space: opts.space ?? (dc.space === 'default' ? 'dry' : dc.space),
    pan: opts.pan, tier: opts.tier, soft: opts.soft,
  });
};

export const renderDrumVoice = (
  sink: DrumSink,
  id: DrumId,
  dc: DrumConfig,
  at: number,
  v: number,
  bus: Bus,
  pan?: number,
  soft?: boolean,
  tier?: SfxTier,
  space?: Space,
): void => {
  if (!dc || !dc.enabled || dc.gain <= 0) return;
  const g = v * dc.gain;
  const sp: Space | undefined = space !== undefined ? space : dc.space !== 'default' ? dc.space : undefined;
  const sfxOr = (musicSp: Space): Space => sp ?? (bus === 'sfx' ? 'sfxRoom' : musicSp);
  const c = { pan, soft, tier };

  const td = (patch: Patch, eff = sp, to = dc.pitchEnd, softOv = soft) => {
    if (dc.pitchStart <= 0 || dc.toneVol * g <= 0) return;
    sink.play({ ...patch, d: dc.toneDecay }, {
      freq: dc.pitchStart, slideTo: to > 0 && to !== dc.pitchStart ? to : undefined,
      at, dur: dc.toneDecay, vol: dc.toneVol * g, bus, pan, soft: softOv, tier, space: eff,
    });
  };
  const fm = (freq: number, dur: number, eff = sp, dt = 0) => {
    if (freq <= 0 || dc.toneVol * g <= 0) return;
    const fmSpec = dc.fmRatio > 0 && dc.fmIndex > 0 ? { ratio: dc.fmRatio, index: dc.fmIndex, decay: dc.fmDecay } : undefined;
    sink.play({ ...DRUM_SINE, d: dc.toneDecay, ...(fmSpec ? { fm: fmSpec } : {}) }, {
      freq, slideTo: dc.pitchEnd > 0 && dc.pitchEnd !== freq ? dc.pitchEnd : undefined,
      at: at + dt, dur, vol: dc.toneVol * g, bus, ...c, space: eff,
    });
  };
  const ns = (eff = sp, extra: Partial<Parameters<DrumSink['noise']>[0]> = {}, dt = 0, scale = 1) => {
    if (dc.noiseVol <= 0) return;
    sink.noise({
      at: at + dt, dur: dc.noiseDur, vol: dc.noiseVol * g * scale, short: dc.noiseShort, filter: dc.noiseFilter,
      sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined, type: dc.noiseType, bus, space: eff, ...c, ...extra,
    });
  };

  switch (id) {
    case 'impactCrack': ns(sp ?? 'dry'); td(DRUM_CRACK_SLAP, sp ?? 'dry'); return;
    case 'impactPunch': renderImpactPunchVoice(sink, dc, at, v, { bus, ...c, space: sp ?? 'dry' }); return;
    case 'kick': case 'synthKick': case 'thud': case 'timpani': case 'taiko': {
      const eff = id === 'timpani' ? sfxOr('hall') : id === 'taiko' ? sfxOr('room') : sp ?? 'dry';
      td(DRUM_WARM_BASS, eff); ns(eff, id === 'taiko' ? {} : { pan: undefined }); return;
    }
    case 'snare': ns(); td(DRUM_SINE); return;
    case 'gatedSnare': {
      const eff = sfxOr('hall');
      td(DRUM_WARM_BASS, 'room'); ns(eff);
      ns(eff, { dur: Math.max(0.08, dc.noiseDur * 0.78), short: false, filter: Math.min(8000, dc.noiseFilter * 1.15), type: 'bandpass', sweepTo: undefined, pan: pan ? -pan : 0.25 }, 0.01, 0.55);
      return;
    }
    case 'brushSnare': {
      const eff = sp ?? 'room';
      ns(eff, { short: false, attack: 0.008, soft: true, sweepTo: undefined });
      td(DRUM_SINE, eff, dc.pitchEnd || dc.pitchStart * 0.7, true);
      return;
    }
    case 'tom': case 'synthTom': {
      const synth = id === 'synthTom';
      const eff = synth ? sp ?? 'hall' : sp;
      td(synth ? DRUM_WARM_BASS : DRUM_SINE, eff);
      if (synth) ns(eff, { short: true, type: 'bandpass', sweepTo: undefined });
      return;
    }
    case 'hat': case 'openHat': case 'ride': ns(); return;
    case 'crash': {
      const eff = sfxOr('hall');
      ns(eff, { dur: bus === 'sfx' && eff !== 'hall' ? Math.min(dc.noiseDur, dc.noiseDur * (0.72 / 1.3)) : dc.noiseDur });
      return;
    }
    case 'clap':
      for (const dt of [0, 0.011, 0.023]) ns(sfxOr('room'), { dur: dt === 0.023 ? dc.noiseDur : 0.02, sweepTo: undefined }, dt);
      return;
    case 'shaker': ns(sp, { attack: Math.min(0.012, dc.noiseDur * 0.4), sweepTo: undefined }); return;
    case 'tamb':
      ns(sp, { sweepTo: undefined });
      ns(sp, { dur: Math.max(0.02, dc.noiseDur * 0.56), filter: Math.min(16000, dc.noiseFilter + 1000), sweepTo: undefined }, 0.03, 0.58);
      return;
    case 'cowbell':
      for (const f of [dc.pitchStart || 540, dc.pitchEnd || 806]) sink.tone({ voice: 'pulse2', duty: 0.5, freq: f, at, dur: dc.toneDecay, vol: dc.toneVol * g, decay: 0.95, bus, space: sp, ...c });
      return;
    case 'woodblock': case 'woodblockLo': fm(dc.pitchStart, Math.max(0.02, dc.toneDecay * 0.8), sp ?? 'dry'); return;
    case 'rim': fm(dc.pitchStart, Math.max(0.015, dc.toneDecay * 0.67), sp ?? 'dry'); ns(sp ?? 'dry', { sweepTo: undefined }); return;
    case 'sleigh': {
      const eff = sfxOr('room'); const base = dc.pitchStart || 3100;
      for (const [r, dt] of [[1, 0], [3650 / 3100, 0.012], [4100 / 3100, 0.02]] as const) {
        sink.play({ ...DRUM_SINE, d: dc.toneDecay }, { freq: base * r, at: at + dt, dur: Math.max(0.02, dc.toneDecay * 0.56), vol: dc.toneVol * g, bus, space: eff, ...c });
      }
      return;
    }
    case 'tick': fm(dc.pitchStart, Math.max(0.01, dc.toneDecay * 0.68), sp ?? 'dry'); return;
    case 'crackle':
      for (let i = 0; i < 4; i++) ns(sp, { filter: Math.min(16000, dc.noiseFilter + i * 1300), sweepTo: undefined }, i * 0.027 + (i % 2) * 0.008);
      return;
    case 'chain':
      for (const [r, dt] of [[1, 0], [3100 / 2300, 0.03], [2700 / 2300, 0.055]] as const) fm((dc.pitchStart || 2300) * r, Math.max(0.015, dc.toneDecay * 0.6), sp, dt);
      return;
    case 'anvil': fm(dc.pitchStart, Math.max(0.04, dc.toneDecay * 0.5), sfxOr('room')); return;
  }
};
