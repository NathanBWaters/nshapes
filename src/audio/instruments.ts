/**
 * The band's instruments and its drum kit, as data on top of the chip.
 *
 * A melodic instrument is a Patch (src/audio/chip.ts): which oscillators, how
 * the note swells and fades, how bright it is and how much room it sits in.
 * Every instrument patch and every drum voice reads live from `AudioConfig`
 * so edits in the Audio Studio take effect instantaneously.
 */
import { chip, type Bus, type Patch, type SfxTier, type Space } from './chip';
import { getActiveAudioConfig, type DrumConfig } from './config';
import type { DrumId, InstrumentId } from './types';

export type { DrumId, InstrumentId };

export const INSTRUMENTS: Record<InstrumentId, Patch> = {
  // The Game Boy voices the tune was born on
  chip: { osc: 'pulse', duty: 0.25, a: 0.004, d: 0.3, s: 0.65, r: 0.04, vol: 0.16 },
  chipSoft: { osc: 'pulse', duty: 0.5, a: 0.004, d: 0.12, s: 0, r: 0.04, vol: 0.2 },

  // Bells and mallets: the casino floor
  bell: { osc: 'sine', fm: { ratio: 3.5, index: 2.2, decay: 0.35 }, a: 0.002, d: 1.1, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  glock: { osc: 'sine', partials: [[4, 0.28]], fm: { ratio: 7, index: 0.6, decay: 0.05 }, a: 0.001, d: 0.5, s: 0, r: 0.1, vol: 0.2, space: 'hall' },
  celesta: { osc: 'triangle', fm: { ratio: 4, index: 0.9, decay: 0.12 }, a: 0.002, d: 0.7, s: 0, r: 0.1, vol: 0.2, space: 'room' },
  musicbox: { osc: 'sine', fm: { ratio: 5.4, index: 1.4, decay: 0.2 }, partials: [[2, 0.15]], a: 0.001, d: 0.9, s: 0, r: 0.1, vol: 0.17, space: 'hall' },
  kalimba: { osc: 'sine', fm: { ratio: 2.76, index: 1.3, decay: 0.06 }, a: 0.001, d: 0.42, s: 0, r: 0.1, vol: 0.24, space: 'room' },
  marimba: { osc: 'sine', partials: [[4, 0.22]], fm: { ratio: 1, index: 0.7, decay: 0.03 }, a: 0.001, d: 0.28, s: 0, r: 0.05, vol: 0.27, space: 'room' },
  vibes: { osc: 'sine', fm: { ratio: 4, index: 0.45, decay: 0.3 }, vibrato: 0.004, a: 0.003, d: 1.3, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  steel: { osc: 'sine', partials: [[2, 0.35]], fm: { ratio: 2, index: 1.5, decay: 0.14 }, a: 0.002, d: 0.55, s: 0, r: 0.1, vol: 0.2, space: 'room' },

  // Plucked strings
  pluck: { osc: 'sawtooth', lp: { hz: 2.2, track: true, env: 5, decay: 0.12, q: 1.2 }, a: 0.002, d: 0.26, s: 0, r: 0.05, vol: 0.2, space: 'room' },
  harp: { osc: 'triangle', partials: [[2, 0.3], [3, 0.1]], a: 0.003, d: 0.9, s: 0, r: 0.2, vol: 0.24, space: 'hall' },
  pizz: { osc: 'triangle', partials: [[2, 0.2]], lp: { hz: 2600 }, a: 0.002, d: 0.16, s: 0, r: 0.04, vol: 0.28, space: 'room' },
  banjo: { osc: 'pulse', duty: 0.25, lp: { hz: 3, track: true, env: 4, decay: 0.07 }, a: 0.001, d: 0.3, s: 0, r: 0.05, vol: 0.17, space: 'room' },
  clav: { osc: 'pulse', duty: 0.125, lp: { hz: 4, track: true, env: 3, decay: 0.05, q: 2 }, a: 0.001, d: 0.15, s: 0, r: 0.03, vol: 0.18 },

  // The orchestra: brass, fast hit-stab brass, strings, voices
  brass: { osc: 'sawtooth', detune: 9, lp: { hz: 2.5, track: true, env: 2.2, decay: 0.18 }, a: 0.03, d: 0.2, s: 0.75, r: 0.09, vol: 0.14, space: 'room' },
  brassStab: { osc: 'sawtooth', detune: 7, lp: { hz: 3.2, track: true, env: 2.8, decay: 0.09 }, a: 0.005, d: 0.14, s: 0.55, r: 0.06, vol: 0.16, space: 'sfxRoom' },
  horn: { osc: 'triangle', partials: [[2, 0.35], [3, 0.12]], lp: { hz: 1500 }, a: 0.05, d: 0.2, s: 0.8, r: 0.12, vol: 0.2, space: 'hall' },
  strings: { osc: 'sawtooth', detune: 13, lp: { hz: 2300 }, vibrato: 0.003, a: 0.11, d: 0.3, s: 0.8, r: 0.3, vol: 0.13, space: 'hall' },
  choir: { osc: 'triangle', detune: 10, partials: [[2, 0.25]], lp: { hz: 1100 }, vibrato: 0.005, a: 0.14, d: 0.3, s: 0.85, r: 0.35, vol: 0.18, space: 'hall' },
  organ: { osc: 'sine', partials: [[2, 0.5], [3, 0.3], [4, 0.18]], a: 0.008, d: 0.1, s: 0.9, r: 0.06, vol: 0.13, space: 'room' },

  // Air and glass
  glass: { osc: 'sine', fm: { ratio: 2, index: 0.3, decay: 0.5 }, a: 0.07, d: 1.5, s: 0, r: 0.3, vol: 0.2, space: 'hall' },
  flute: { osc: 'triangle', vibrato: 0.006, a: 0.04, d: 0.15, s: 0.85, r: 0.08, vol: 0.24, space: 'room' },
  whistle: { osc: 'sine', vibrato: 0.008, a: 0.03, d: 0.1, s: 0.9, r: 0.06, vol: 0.2, space: 'room' },
  accordion: { osc: 'pulse', duty: 0.5, detune: 7, lp: { hz: 2800 }, a: 0.03, d: 0.1, s: 0.9, r: 0.07, vol: 0.13 },

  // Power: the sound of an evolution
  saw: { osc: 'sawtooth', detune: 19, lp: { hz: 5, track: true, env: 1.5, decay: 0.2 }, a: 0.004, d: 0.3, s: 0.45, r: 0.12, vol: 0.14, space: 'echo' },
  theremin: { osc: 'sine', vibrato: 0.012, a: 0.06, d: 0.2, s: 0.9, r: 0.2, vol: 0.2, space: 'hall' },
  sub: { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 480 }, a: 0.004, d: 0.3, s: 0.6, r: 0.08, vol: 0.24 },
  toy: { osc: 'triangle', fm: { ratio: 6, index: 0.5, decay: 0.04 }, a: 0.001, d: 0.22, s: 0, r: 0.04, vol: 0.22 },

  // Synthwave / Outrun / Chillsynth / Darksynth palette (playlist-inspired new song engines)
  junoPad: { osc: 'sawtooth', detune: 16, partials: [[0.5, 0.32], [2, 0.12]], lp: { hz: 2200, q: 0.9 }, vibrato: 0.003, a: 0.06, d: 0.4, s: 0.82, r: 0.35, vol: 0.12, space: 'hall' },
  synthBass: { osc: 'sawtooth', detune: 6, partials: [[0.5, 0.45]], lp: { hz: 3.4, track: true, env: 2.6, decay: 0.09, q: 1.5 }, a: 0.003, d: 0.16, s: 0.42, r: 0.04, vol: 0.23, space: 'dry' },
  fmBass: { osc: 'sawtooth', partials: [[0.5, 0.5]], fm: { ratio: 2, index: 2.6, decay: 0.07 }, lp: { hz: 4.2, track: true, env: 3.2, decay: 0.08, q: 2.1 }, a: 0.002, d: 0.18, s: 0.32, r: 0.035, vol: 0.22, space: 'dry' },
  fuzzBass: { osc: 'square', detune: 11, partials: [[0.5, 0.55], [3, 0.22]], fm: { ratio: 1.5, index: 1.4, decay: 0.12 }, lp: { hz: 1900, env: 1.6, decay: 0.08, q: 1.8 }, a: 0.002, d: 0.18, s: 0.68, r: 0.04, vol: 0.19, space: 'dry' },
  retroBrass: { osc: 'sawtooth', detune: 14, partials: [[0.5, 0.25]], lp: { hz: 3.0, track: true, env: 2.6, decay: 0.22, q: 1.1 }, vibrato: 0.004, a: 0.025, d: 0.25, s: 0.72, r: 0.16, vol: 0.14, space: 'hall' },
  funkGuitar: { osc: 'pulse', duty: 0.25, detune: 5, lp: { hz: 3400, env: 1.8, decay: 0.045, q: 1.6 }, a: 0.001, d: 0.11, s: 0, r: 0.025, vol: 0.17, space: 'room' },
  vocalChop: { osc: 'sawtooth', detune: 9, fm: { ratio: 3.0, index: 1.1, decay: 0.09 }, lp: { hz: 2400, env: 1.2, decay: 0.08, q: 3.2 }, a: 0.006, d: 0.18, s: 0.2, r: 0.06, vol: 0.16, space: 'hall' },
  cosmicLead: { osc: 'sawtooth', detune: 12, partials: [[2, 0.14]], lp: { hz: 3200, env: 1.2, decay: 0.18, q: 1.1 }, vibrato: 0.006, a: 0.018, d: 0.28, s: 0.78, r: 0.22, vol: 0.17, space: 'echo' },
  shredLead: { osc: 'pulse', duty: 0.125, detune: 15, fm: { ratio: 2.0, index: 1.8, decay: 0.08 }, lp: { hz: 4600, env: 2.4, decay: 0.11, q: 2.2 }, vibrato: 0.008, a: 0.004, d: 0.22, s: 0.74, r: 0.14, vol: 0.16, space: 'echo' },
  arpPluck: { osc: 'sawtooth', detune: 7, lp: { hz: 2.6, track: true, env: 4.2, decay: 0.09, q: 1.5 }, a: 0.002, d: 0.19, s: 0, r: 0.04, vol: 0.18, space: 'echo' },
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
  vol?: number;
  pan?: number;
  bus?: Bus;
  space?: Space;
  tier?: SfxTier;
  soft?: boolean;
  slideTo?: number;
  slideFrom?: number;
  slideDur?: number;
  lpHz?: number;
  detuneCents?: number;
  sidechain?: boolean;
}

/** Resolve the live active patch for an instrument from AudioConfig. */
export const getActiveInstrumentPatch = (inst: InstrumentId): Patch =>
  getActiveAudioConfig().instruments[inst] ?? INSTRUMENTS[inst];

/** Play one note on an instrument (reads live AudioConfig patch). */
export const note = (inst: InstrumentId, freq: number, at: number, dur: number, o: NoteOpts = {}) =>
  chip.play(getActiveInstrumentPatch(inst), { freq, at, dur, ...o });

// ─── Drum kit ───────────────────────────────────────────────────────────────

export const DRUM_IDS: readonly DrumId[] = [
  'kick', 'snare', 'hat', 'openHat', 'clap', 'shaker', 'tamb', 'cowbell', 'woodblock', 'woodblockLo',
  'rim', 'sleigh', 'tick', 'crash', 'ride', 'timpani', 'taiko', 'tom', 'crackle', 'thud', 'chain', 'anvil',
  'impactCrack', 'impactPunch',
  'synthKick', 'gatedSnare', 'synthTom', 'brushSnare',
];

type Hit = (at: number, vol: number, bus: Bus, pan?: number, soft?: boolean, tier?: SfxTier, space?: Space) => void;

const SINE: Patch = { osc: 'sine', a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
/** Warm low-end body with 2nd & 3rd harmonics so phone speakers hear kicks/drops via missing-fundamental. */
const WARM_BASS: Patch = { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 520 }, a: 0.001, d: 0.2, s: 0, r: 0.02, vol: 1 };
/** Dry sub-2ms transient slap for Sakurai Ep. #165 hitstop onset. */
const CRACK_SLAP: Patch = { osc: 'triangle', a: 0.0005, d: 0.022, s: 0, r: 0.005, vol: 0.9, space: 'dry' };
/** Dry tight punch body (42-58 ms) with 2nd harmonic for phone clarity inside hitstop. */
const PUNCH_BODY: Patch = { osc: 'triangle', partials: [[2, 0.35]], lp: { hz: 920 }, a: 0.001, d: 0.05, s: 0, r: 0.008, vol: 0.95, space: 'dry' };

const resolveDrumSpace = (dc: DrumConfig, explicitSpace: Space | undefined, fallbackSpace?: Space): Space | undefined => {
  if (explicitSpace !== undefined) return explicitSpace;
  if (dc.space !== 'default') return dc.space;
  return fallbackSpace;
};

const playToneDrop = (
  patch: Patch,
  from: number,
  to: number,
  d: number,
  vol: number,
  at: number,
  bus: Bus,
  pan?: number,
  soft?: boolean,
  tier?: SfxTier,
  space?: Space
) => {
  if (from <= 0 || vol <= 0) return;
  chip.play(
    { ...patch, d },
    { freq: from, slideTo: to > 0 && to !== from ? to : undefined, at, dur: d, vol, bus, pan, soft, tier, space }
  );
};

const playFmSine = (
  dc: DrumConfig,
  freq: number,
  dur: number,
  vol: number,
  at: number,
  bus: Bus,
  pan?: number,
  soft?: boolean,
  tier?: SfxTier,
  space?: Space
) => {
  if (freq <= 0 || vol <= 0) return;
  const fm = dc.fmRatio > 0 && dc.fmIndex > 0 ? { ratio: dc.fmRatio, index: dc.fmIndex, decay: dc.fmDecay } : undefined;
  chip.play(
    { ...SINE, d: dc.toneDecay, ...(fm ? { fm } : {}) },
    { freq, slideTo: dc.pitchEnd > 0 && dc.pitchEnd !== freq ? dc.pitchEnd : undefined, at, dur, vol, bus, pan, soft, tier, space }
  );
};

/** Dry <2 ms transient crack + tight 30-58 ms hitstop punch helper. */
export const impactPunch = (
  at: number,
  vol = 1,
  opts: { durMs?: number; bus?: Bus; pan?: number; tier?: SfxTier; soft?: boolean; space?: Space } = {}
) => {
  const dc = getActiveAudioConfig().drums.voices.impactPunch;
  if (!dc.enabled || dc.gain <= 0) return;
  const durScale = dc.toneDecay / 0.048;
  const durSec = Math.max(0.02, Math.min(0.25, ((opts.durMs ?? 48) / 1000) * durScale));
  const space = opts.space ?? (dc.space === 'default' ? 'dry' : dc.space);
  chip.play(
    { ...PUNCH_BODY, d: durSec, vol: dc.toneVol },
    {
      freq: dc.pitchStart,
      slideTo: dc.pitchEnd > 0 ? dc.pitchEnd : undefined,
      at,
      dur: durSec,
      vol: vol * dc.gain,
      bus: opts.bus ?? 'sfx',
      space,
      pan: opts.pan,
      tier: opts.tier,
      soft: opts.soft,
    }
  );
};

const hitWithConfig = (id: DrumId): Hit => (at, v, bus, pan, soft, tier, space) => {
  const dc = getActiveAudioConfig().drums.voices[id];
  if (!dc || !dc.enabled || dc.gain <= 0) return;
  const g = v * dc.gain;
  const sp = resolveDrumSpace(dc, space);

  switch (id) {
    case 'impactCrack': {
      const effSpace = sp ?? 'dry';
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, space: effSpace, pan, soft, tier,
        });
      }
      if (dc.toneVol > 0 && dc.pitchStart > 0) {
        chip.play({ ...CRACK_SLAP, d: dc.toneDecay }, {
          freq: dc.pitchStart, slideTo: dc.pitchEnd > 0 ? dc.pitchEnd : undefined,
          at, dur: dc.toneDecay, vol: dc.toneVol * g, bus, space: effSpace, pan, soft, tier,
        });
      }
      return;
    }
    case 'impactPunch': {
      // Base 48 ms scales linearly by `dc.toneDecay / 0.048` inside `impactPunch` (avoid squaring `toneDecay`)
      impactPunch(at, v, { bus, pan, soft, tier, space: sp ?? 'dry' });
      return;
    }
    case 'kick':
    case 'synthKick':
    case 'thud': {
      const effSpace = sp ?? 'dry';
      playToneDrop(WARM_BASS, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, space: effSpace, soft, tier,
        });
      }
      return;
    }
    case 'timpani': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'hall');
      playToneDrop(WARM_BASS, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, space: effSpace, soft, tier,
        });
      }
      return;
    }
    case 'taiko': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'room');
      playToneDrop(WARM_BASS, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, pan, space: effSpace, soft, tier,
        });
      }
      return;
    }
    case 'snare': {
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, pan, space: sp, soft, tier,
        });
      }
      playToneDrop(SINE, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, sp);
      return;
    }
    case 'gatedSnare': {
      // Classic 80s LinnDrum / DMX snare crack + dense gated hall burst cutting cleanly before next beat
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'hall');
      playToneDrop(WARM_BASS, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, 'room');
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, pan, space: effSpace, soft, tier,
        });
        // Stereo clap sheen layered 10ms behind for authentic 80s width
        chip.noise({
          at: at + 0.01, dur: Math.max(0.08, dc.noiseDur * 0.78), vol: dc.noiseVol * 0.55 * g, short: false,
          filter: Math.min(8000, dc.noiseFilter * 1.15), type: 'bandpass', bus, pan: pan ? -pan : 0.25, space: effSpace, soft, tier,
        });
      }
      return;
    }
    case 'brushSnare': {
      // Very light airy beat 2 & 4 brush/rim whisper for calm overworld grooves
      const effSpace = sp ?? 'room';
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: false,
          filter: dc.noiseFilter, type: dc.noiseType, attack: 0.008,
          bus, pan, space: effSpace, soft: true, tier,
        });
      }
      if (dc.toneVol > 0 && dc.pitchStart > 0) {
        playToneDrop(SINE, dc.pitchStart, dc.pitchEnd || dc.pitchStart * 0.7, dc.toneDecay, dc.toneVol * g, at, bus, pan, true, tier, effSpace);
      }
      return;
    }
    case 'tom':
    case 'synthTom': {
      const effSpace = id === 'synthTom' ? (sp ?? 'hall') : sp;
      playToneDrop(id === 'synthTom' ? WARM_BASS : SINE, dc.pitchStart, dc.pitchEnd, dc.toneDecay, dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      if (id === 'synthTom' && dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: true,
          filter: dc.noiseFilter, type: 'bandpass', bus, pan, space: effSpace, soft, tier,
        });
      }
      return;
    }
    case 'hat':
    case 'openHat':
    case 'ride': {
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, pan, space: sp, soft, tier,
        });
      }
      return;
    }
    case 'crash': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'hall');
      const effDur = bus === 'sfx' && effSpace !== 'hall' ? Math.min(dc.noiseDur, dc.noiseDur * (0.72 / 1.3)) : dc.noiseDur;
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: effDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, sweepTo: dc.noiseSweepTo > 0 ? dc.noiseSweepTo : undefined,
          type: dc.noiseType, bus, pan, soft, tier, space: effSpace,
        });
      }
      return;
    }
    case 'clap': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'room');
      if (dc.noiseVol > 0) {
        for (const dt of [0, 0.011, 0.023]) {
          chip.noise({
            at: at + dt, dur: dt === 0.023 ? dc.noiseDur : 0.02, vol: dc.noiseVol * g, short: dc.noiseShort,
            filter: dc.noiseFilter, type: dc.noiseType, bus, pan, space: effSpace, soft, tier,
          });
        }
      }
      return;
    }
    case 'shaker': {
      if (dc.noiseVol > 0) {
        chip.noise({
          at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort,
          filter: dc.noiseFilter, type: dc.noiseType, attack: Math.min(0.012, dc.noiseDur * 0.4),
          bus, pan, space: sp, soft, tier,
        });
      }
      return;
    }
    case 'tamb': {
      if (dc.noiseVol > 0) {
        chip.noise({ at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort, filter: dc.noiseFilter, type: dc.noiseType, bus, pan, space: sp, soft, tier });
        chip.noise({ at: at + 0.03, dur: Math.max(0.02, dc.noiseDur * 0.56), vol: dc.noiseVol * 0.58 * g, short: dc.noiseShort, filter: Math.min(16000, dc.noiseFilter + 1000), type: dc.noiseType, bus, pan, space: sp, soft, tier });
      }
      return;
    }
    case 'cowbell': {
      const f1 = dc.pitchStart || 540;
      const f2 = dc.pitchEnd || 806;
      for (const f of [f1, f2]) {
        chip.tone({ voice: 'pulse2', duty: 0.5, freq: f, at, dur: dc.toneDecay, vol: dc.toneVol * g, decay: 0.95, bus, pan, space: sp, soft, tier });
      }
      return;
    }
    case 'woodblock':
    case 'woodblockLo': {
      playFmSine(dc, dc.pitchStart, Math.max(0.02, dc.toneDecay * 0.8), dc.toneVol * g, at, bus, pan, soft, tier, sp ?? 'dry');
      return;
    }
    case 'rim': {
      const effSpace = sp ?? 'dry';
      playFmSine(dc, dc.pitchStart, Math.max(0.015, dc.toneDecay * 0.67), dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      if (dc.noiseVol > 0) {
        chip.noise({ at, dur: dc.noiseDur, vol: dc.noiseVol * g, short: dc.noiseShort, filter: dc.noiseFilter, type: dc.noiseType, bus, space: effSpace, pan, soft, tier });
      }
      return;
    }
    case 'sleigh': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'room');
      const base = dc.pitchStart || 3100;
      for (const [ratio, dt] of [[1, 0], [3650 / 3100, 0.012], [4100 / 3100, 0.02]] as const) {
        chip.play({ ...SINE, d: dc.toneDecay }, { freq: base * ratio, at: at + dt, dur: Math.max(0.02, dc.toneDecay * 0.56), vol: dc.toneVol * g, bus, pan, space: effSpace, soft, tier });
      }
      return;
    }
    case 'tick': {
      playFmSine(dc, dc.pitchStart, Math.max(0.01, dc.toneDecay * 0.68), dc.toneVol * g, at, bus, pan, soft, tier, sp ?? 'dry');
      return;
    }
    case 'crackle': {
      if (dc.noiseVol > 0) {
        for (let i = 0; i < 4; i++) {
          chip.noise({
            at: at + i * 0.027 + (i % 2) * 0.008, dur: dc.noiseDur, vol: dc.noiseVol * g,
            short: dc.noiseShort, filter: Math.min(16000, dc.noiseFilter + i * 1300), type: dc.noiseType,
            bus, pan, space: sp, soft, tier,
          });
        }
      }
      return;
    }
    case 'chain': {
      const base = dc.pitchStart || 2300;
      for (const [ratio, dt] of [[1, 0], [3100 / 2300, 0.03], [2700 / 2300, 0.055]] as const) {
        playFmSine(dc, base * ratio, Math.max(0.015, dc.toneDecay * 0.6), dc.toneVol * g, at + dt, bus, pan, soft, tier, sp);
      }
      return;
    }
    case 'anvil': {
      const effSpace = sp ?? (bus === 'sfx' ? 'sfxRoom' : 'room');
      playFmSine(dc, dc.pitchStart, Math.max(0.04, dc.toneDecay * 0.5), dc.toneVol * g, at, bus, pan, soft, tier, effSpace);
      return;
    }
  }
};

export const DRUMS: Record<DrumId, Hit> = Object.fromEntries(
  DRUM_IDS.map((id) => [id, hitWithConfig(id)])
) as Record<DrumId, Hit>;

/** Hit one drum. */
export const drum = (
  id: DrumId,
  at: number,
  vol = 1,
  bus: Bus = 'music',
  pan?: number,
  soft?: boolean,
  tier?: SfxTier,
  space?: Space
) => DRUMS[id](at, vol, bus, pan, soft, tier, space);

// ─── Movie-trailer one-shots ────────────────────────────────────────────────

/** A rising sweep that lands at `at + dur`: something big is about to happen. */
export const riser = (at: number, dur: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.riser;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain;
  chip.noise({ at, dur: dur + 0.04, vol: 0.5 * g, filter: 500, sweepTo: 9000, attack: dur, bus, space: bus === 'sfx' ? 'sfxRoom' : 'room', tier });
  chip.play(getActiveInstrumentPatch('saw'), { freq: 110, slideTo: 880, at, dur, vol: 0.5 * g, bus, space: bus === 'sfx' ? 'sfxRoom' : 'echo', tier });
};

/** The opposite: the power drains away. */
export const downlifter = (at: number, dur: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.downlifter;
  if (!os.enabled || os.gain <= 0) return;
  const g = vol * os.gain;
  chip.noise({ at, dur, vol: 0.4 * g, filter: 7000, sweepTo: 250, bus, space: bus === 'sfx' ? 'sfxRoom' : 'room', tier });
  chip.play({ ...SINE, d: dur }, { freq: 440, slideTo: 55, at, dur, vol: 0.3 * g, bus, tier });
};

/** A sub-bass drop under a huge hit. */
export const subDrop = (at: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.subDrop;
  if (!os.enabled || os.gain <= 0) return;
  chip.play({ ...WARM_BASS, d: 0.7 }, { freq: 110, slideTo: 30, at, dur: 0.7, vol: 0.85 * vol * os.gain, bus, space: 'dry', tier });
};
