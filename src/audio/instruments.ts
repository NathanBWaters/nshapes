/**
 * The band's instruments and drum kit on top of the chip.
 * Every patch & drum voice reads live from `AudioConfig`.
 */
import { chip, type Bus, type Patch, type SfxTier, type Space } from './chip';
import { DEFAULT_INSTRUMENT_PATCHES, getActiveAudioConfig } from './config';
import type { DrumId, InstrumentId } from './types';

export type { DrumId, InstrumentId };

export const INSTRUMENTS: Record<InstrumentId, Patch> = {
  ...DEFAULT_INSTRUMENT_PATCHES,
  pluck: { ...DEFAULT_INSTRUMENT_PATCHES.pluck, vol: 0.2 },
  banjo: { ...DEFAULT_INSTRUMENT_PATCHES.banjo, vol: 0.17 },
  clav: { ...DEFAULT_INSTRUMENT_PATCHES.clav, vol: 0.18 },
  junoPad: { ...DEFAULT_INSTRUMENT_PATCHES.junoPad, partials: [[0.5, 0.32], [2, 0.12]] },
  fuzzBass: { ...DEFAULT_INSTRUMENT_PATCHES.fuzzBass, partials: [[0.5, 0.55], [3, 0.22]], s: 0.68, vol: 0.19 },
};

export const INSTRUMENT_IDS = Object.keys(INSTRUMENTS) as InstrumentId[];

export const INSTRUMENT_NAMES: Record<InstrumentId, string> = {
  chip: 'Chip lead', chipSoft: 'Chip blip', bell: 'Bell', glock: 'Glockenspiel', celesta: 'Celesta', musicbox: 'Music box',
  kalimba: 'Kalimba', marimba: 'Marimba', vibes: 'Vibraphone', steel: 'Steel drum', pluck: 'Plucked synth', harp: 'Harp',
  pizz: 'Pizzicato strings', banjo: 'Banjo', clav: 'Clavinet', brass: 'Brass', brassStab: 'Brass stab', horn: 'French horn',
  strings: 'Strings', choir: 'Choir', organ: 'Organ', glass: 'Glass harmonica', flute: 'Flute', whistle: 'Whistle',
  accordion: 'Accordion', saw: 'Supersaw', theremin: 'Theremin', sub: 'Sub bass', toy: 'Toy piano',
  junoPad: 'Juno chorus pad', synthBass: 'Outrun synth bass', fmBass: 'FM slap bass', fuzzBass: 'Chainsaw fuzz bass',
  retroBrass: 'Retro OB-Xa brass', funkGuitar: 'Muted funk guitar', vocalChop: 'Formant vocal chop',
  cosmicLead: 'Cosmic glide lead', shredLead: '80s shred synth', arpPluck: 'Starlight arp pluck',
};

export interface NoteOpts {
  vol?: number; pan?: number; bus?: Bus; space?: Space; tier?: SfxTier; soft?: boolean;
  slideTo?: number; slideFrom?: number; slideDur?: number; lpHz?: number; detuneCents?: number; sidechain?: boolean;
}

export const getActiveInstrumentPatch = (inst: InstrumentId): Patch =>
  getActiveAudioConfig().instruments[inst] ?? INSTRUMENTS[inst];

export const note = (inst: InstrumentId, freq: number, at: number, dur: number, o: NoteOpts = {}) =>
  chip.play(getActiveInstrumentPatch(inst), { freq, at, dur, ...o });

// ─── Drum kit ───────────────────────────────────────────────────────────────

export const DRUM_IDS: readonly DrumId[] = [
  'kick', 'snare', 'hat', 'openHat', 'clap', 'shaker', 'tamb', 'cowbell', 'woodblock', 'woodblockLo',
  'rim', 'sleigh', 'tick', 'crash', 'ride', 'timpani', 'taiko', 'tom', 'crackle', 'thud', 'chain', 'anvil',
  'impactCrack', 'impactPunch', 'synthKick', 'gatedSnare', 'synthTom', 'brushSnare',
];

type Hit = (at: number, vol: number, bus: Bus, pan?: number, soft?: boolean, tier?: SfxTier, space?: Space) => void;

const SINE: Patch = { osc: 'sine', a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
const WARM_BASS: Patch = { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 520 }, a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
const CRACK_SLAP: Patch = { osc: 'triangle', a: 0.0005, d: 0.022, s: 0, r: 0.005, vol: 0.9, space: 'dry' };
const PUNCH_BODY: Patch = { osc: 'triangle', partials: [[2, 0.35]], lp: { hz: 920 }, a: 0.001, d: 0.05, s: 0, r: 0.008, vol: 0.95, space: 'dry' };

/** Dry <2 ms transient crack + tight 30-58 ms hitstop punch helper. */
export const impactPunch = (
  at: number, vol = 1,
  opts: { durMs?: number; bus?: Bus; pan?: number; tier?: SfxTier; soft?: boolean; space?: Space } = {}
) => {
  const dc = getActiveAudioConfig().drums.voices.impactPunch;
  if (!dc.enabled || dc.gain <= 0) return;
  const durSec = Math.max(0.02, Math.min(0.25, ((opts.durMs ?? 48) / 1000) * (dc.toneDecay / 0.048)));
  chip.play({ ...PUNCH_BODY, d: durSec, vol: dc.toneVol }, {
    freq: dc.pitchStart, slideTo: dc.pitchEnd > 0 ? dc.pitchEnd : undefined, at, dur: durSec,
    vol: vol * dc.gain, bus: opts.bus ?? 'sfx', space: opts.space ?? (dc.space === 'default' ? 'dry' : dc.space),
    pan: opts.pan, tier: opts.tier, soft: opts.soft,
  });
};

const hitWithConfig = (id: DrumId): Hit => (at, v, bus, pan, soft, tier, space) => {
  const dc = getActiveAudioConfig().drums.voices[id];
  if (!dc || !dc.enabled || dc.gain <= 0) return;
  const g = v * dc.gain;
  const sp: Space | undefined = space !== undefined ? space : dc.space !== 'default' ? dc.space : undefined;
  const sfxOr = (musicSp: Space): Space => sp ?? (bus === 'sfx' ? 'sfxRoom' : musicSp);
  const c = { pan, soft, tier };

  const td = (patch: Patch, eff = sp, to = dc.pitchEnd, softOv = soft) => {
    if (dc.pitchStart <= 0 || dc.toneVol * g <= 0) return;
    chip.play({ ...patch, d: dc.toneDecay }, {
      freq: dc.pitchStart, slideTo: to > 0 && to !== dc.pitchStart ? to : undefined,
      at, dur: dc.toneDecay, vol: dc.toneVol * g, bus, pan, soft: softOv, tier, space: eff,
    });
  };
  const fm = (freq: number, dur: number, eff = sp, dt = 0) => {
    if (freq <= 0 || dc.toneVol * g <= 0) return;
    const fmSpec = dc.fmRatio > 0 && dc.fmIndex > 0 ? { ratio: dc.fmRatio, index: dc.fmIndex, decay: dc.fmDecay } : undefined;
    chip.play({ ...SINE, d: dc.toneDecay, ...(fmSpec ? { fm: fmSpec } : {}) }, {
      freq, slideTo: dc.pitchEnd > 0 && dc.pitchEnd !== freq ? dc.pitchEnd : undefined,
      at: at + dt, dur, vol: dc.toneVol * g, bus, ...c, space: eff,
    });
  };
  const ns = (eff = sp, extra: Partial<Parameters<typeof chip.noise>[0]> = {}, dt = 0, scale = 1) => {
    if (dc.noiseVol <= 0) return;
    chip.noise({
      at: at + dt, dur: dc.noiseDur, vol: dc.noiseVol * g * scale, short: dc.noiseShort, filter: dc.noiseFilter,
      sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined, type: dc.noiseType, bus, space: eff, ...c, ...extra,
    });
  };

  switch (id) {
    case 'impactCrack': ns(sp ?? 'dry'); td(CRACK_SLAP, sp ?? 'dry'); return;
    case 'impactPunch': impactPunch(at, v, { bus, ...c, space: sp ?? 'dry' }); return;
    case 'kick': case 'synthKick': case 'thud': case 'timpani': case 'taiko': {
      const eff = id === 'timpani' ? sfxOr('hall') : id === 'taiko' ? sfxOr('room') : sp ?? 'dry';
      td(WARM_BASS, eff); ns(eff, id === 'taiko' ? {} : { pan: undefined }); return;
    }
    case 'snare': ns(); td(SINE); return;
    case 'gatedSnare': {
      const eff = sfxOr('hall');
      td(WARM_BASS, 'room'); ns(eff);
      ns(eff, { dur: Math.max(0.08, dc.noiseDur * 0.78), short: false, filter: Math.min(8000, dc.noiseFilter * 1.15), type: 'bandpass', sweepTo: undefined, pan: pan ? -pan : 0.25 }, 0.01, 0.55);
      return;
    }
    case 'brushSnare': {
      const eff = sp ?? 'room';
      ns(eff, { short: false, attack: 0.008, soft: true, sweepTo: undefined });
      td(SINE, eff, dc.pitchEnd || dc.pitchStart * 0.7, true);
      return;
    }
    case 'tom': case 'synthTom': {
      const synth = id === 'synthTom';
      const eff = synth ? sp ?? 'hall' : sp;
      td(synth ? WARM_BASS : SINE, eff);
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
      for (const f of [dc.pitchStart || 540, dc.pitchEnd || 806]) chip.tone({ voice: 'pulse2', duty: 0.5, freq: f, at, dur: dc.toneDecay, vol: dc.toneVol * g, decay: 0.95, bus, space: sp, ...c });
      return;
    case 'woodblock': case 'woodblockLo': fm(dc.pitchStart, Math.max(0.02, dc.toneDecay * 0.8), sp ?? 'dry'); return;
    case 'rim': fm(dc.pitchStart, Math.max(0.015, dc.toneDecay * 0.67), sp ?? 'dry'); ns(sp ?? 'dry', { sweepTo: undefined }); return;
    case 'sleigh': {
      const eff = sfxOr('room'); const base = dc.pitchStart || 3100;
      for (const [r, dt] of [[1, 0], [3650 / 3100, 0.012], [4100 / 3100, 0.02]] as const) {
        chip.play({ ...SINE, d: dc.toneDecay }, { freq: base * r, at: at + dt, dur: Math.max(0.02, dc.toneDecay * 0.56), vol: dc.toneVol * g, bus, space: eff, ...c });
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

export const DRUMS: Record<DrumId, Hit> = Object.fromEntries(DRUM_IDS.map((id) => [id, hitWithConfig(id)])) as Record<DrumId, Hit>;

export const drum = (id: DrumId, at: number, vol = 1, bus: Bus = 'music', pan?: number, soft?: boolean, tier?: SfxTier, space?: Space) =>
  DRUMS[id](at, vol, bus, pan, soft, tier, space);

// ─── Movie-trailer one-shots ────────────────────────────────────────────────

export const riser = (at: number, dur: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.riser;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain;
  chip.noise({ at, dur: dur + 0.04, vol: 0.5 * g, filter: 500, sweepTo: 9000, attack: dur, bus, space: bus === 'sfx' ? 'sfxRoom' : 'room', tier });
  chip.play(getActiveInstrumentPatch('saw'), { freq: 110, slideTo: 880, at, dur, vol: 0.5 * g, bus, space: bus === 'sfx' ? 'sfxRoom' : 'echo', tier });
};

export const downlifter = (at: number, dur: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.downlifter;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain;
  chip.noise({ at, dur, vol: 0.4 * g, filter: 7000, sweepTo: 250, bus, space: bus === 'sfx' ? 'sfxRoom' : 'room', tier });
  chip.play({ ...SINE, d: dur }, { freq: 440, slideTo: 55, at, dur, vol: 0.3 * g, bus, tier });
};

export const subDrop = (at: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.subDrop;
  if (!os.enabled || os.gain <= 0) return;
  chip.play({ ...WARM_BASS, d: 0.7 }, { freq: 110, slideTo: 30, at, dur: 0.7, vol: 0.85 * vol * os.gain, bus, space: 'dry', tier });
};
