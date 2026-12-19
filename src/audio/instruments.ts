/**
 * The band's instruments and drum kit on top of the chip.
 * Every patch & drum voice reads live from `AudioConfig` and automatically uses
 * pre-baked PCM buffers from `audioSampler` when warm on live contexts.
 */
import { chip, type Bus, type Patch, type SfxTier, type Space } from './chip';
import { DEFAULT_INSTRUMENT_PATCHES, getActiveAudioConfig } from './config';
import {
  DRUM_IDS, DRUM_SINE, DRUM_WARM_BASS, renderDrumVoice, renderImpactPunchVoice,
  resolveDrumSpace, type DrumSink,
} from './drumRecipes';
import { audioSampler } from './sampler';
import type { DrumId, InstrumentId } from './types';

export { DRUM_IDS };
export type { DrumId, InstrumentId };

export const INSTRUMENTS: Record<InstrumentId, Patch> = DEFAULT_INSTRUMENT_PATCHES;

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

export const note = (inst: InstrumentId, freq: number, at: number, dur: number, o: NoteOpts = {}) => {
  const patch = getActiveInstrumentPatch(inst);
  if (!chip.isOffline && Number.isFinite(freq) && freq > 0 && Number.isFinite(dur) && dur > 0) {
    const safeDur = Math.max(0.004, dur);
    const maxOscHz = getActiveAudioConfig().buses.maxOscFreqHz;
    const clampedFreq = Math.min(maxOscHz, Math.max(20, freq));
    const detuneMult = o.detuneCents && Number.isFinite(o.detuneCents) ? Math.pow(2, o.detuneCents / 1200) : 1;
    const upwardSlideFactor =
      o.slideTo !== undefined && Number.isFinite(o.slideTo) && o.slideTo > clampedFreq
        ? Math.min(4, o.slideTo / clampedFreq)
        : 1;
    const baked = audioSampler.getInstrument(inst, patch, clampedFreq, safeDur, detuneMult * upwardSlideFactor);
    if (baked) {
      const rate = baked.rate * detuneMult;
      const slideFromRate =
        o.slideFrom !== undefined && Number.isFinite(o.slideFrom) && o.slideFrom > 20 && Math.abs(o.slideFrom - clampedFreq) > 0.5
          ? (Math.min(maxOscHz, Math.max(20, o.slideFrom)) / baked.sample.rootFreq) * detuneMult
          : undefined;
      const slideToRate =
        o.slideTo !== undefined && Number.isFinite(o.slideTo) && o.slideTo > 0
          ? (Math.min(maxOscHz, Math.max(20, o.slideTo)) / baked.sample.rootFreq) * detuneMult
          : undefined;
      let extraLpHz: number | undefined;
      if (o.lpHz !== undefined && Number.isFinite(o.lpHz) && o.lpHz > 0 && o.lpHz < 15000) {
        const patchLp = patch.lp ? (patch.lp.track ? patch.lp.hz * clampedFreq : patch.lp.hz) : Infinity;
        if (o.lpHz < patchLp * 0.95) extraLpHz = o.lpHz;
      }
      const holdDur = patch.s === 0 ? Math.min(patch.d, safeDur) : Math.max(patch.a, safeDur);
      const vol = (o.vol !== undefined && Number.isFinite(o.vol) ? Math.max(0, o.vol) : 1) * patch.vol;
      chip.playSample({
        buffer: baked.sample.buffer,
        at,
        dur: holdDur,
        release: patch.r,
        vol,
        rate,
        slideFromRate,
        slideDur: o.slideDur,
        slideToRate,
        lpHz: extraLpHz,
        bus: o.bus,
        space: o.space,
        patchSpace: patch.space,
        tier: o.tier,
        pan: o.pan,
        sidechain: o.sidechain,
        soft: o.soft,
      });
      audioSampler.recordBakedHit();
      return;
    }
  }
  audioSampler.recordLiveFallback();
  chip.play(patch, { freq, at, dur, ...o });
};

// ─── Drum kit ───────────────────────────────────────────────────────────────

type Hit = (at: number, vol: number, bus: Bus, pan?: number, soft?: boolean, tier?: SfxTier, space?: Space) => void;

const LIVE_DRUM_SINK: DrumSink = {
  play: (p, o) => chip.play(p, o),
  tone: (o) => chip.tone(o),
  noise: (o) => chip.noise(o),
};

/** Dry <2 ms transient crack + tight 30-58 ms hitstop punch helper. */
export const impactPunch = (
  at: number, vol = 1,
  opts: { durMs?: number; bus?: Bus; pan?: number; tier?: SfxTier; soft?: boolean; space?: Space } = {}
) => {
  const dc = getActiveAudioConfig().drums.voices.impactPunch;
  if (!dc.enabled || dc.gain <= 0) return;
  if (!chip.isOffline) {
    const baked = audioSampler.getDrum('impactPunch', dc);
    if (baked) {
      const durMs = Math.max(20, Math.min(250, opts.durMs ?? 48));
      const rate = Math.max(0.65, Math.min(1.5, 48 / durMs));
      chip.playSample({
        buffer: baked.buffer, at, vol: vol * dc.gain, rate,
        bus: opts.bus ?? 'sfx',
        space: opts.space ?? (dc.space === 'default' ? 'dry' : dc.space),
        pan: opts.pan, tier: opts.tier, soft: opts.soft,
      });
      audioSampler.recordBakedHit();
      return;
    }
  }
  audioSampler.recordLiveFallback();
  renderImpactPunchVoice(LIVE_DRUM_SINK, dc, at, vol, opts);
};

const hitWithConfig = (id: DrumId): Hit => (at, v, bus, pan, soft, tier, space) => {
  const dc = getActiveAudioConfig().drums.voices[id];
  if (!dc || !dc.enabled || dc.gain <= 0) return;
  if (!chip.isOffline) {
    const baked = audioSampler.getDrum(id, dc);
    if (baked) {
      const eff = resolveDrumSpace(id, dc, bus, space);
      const crashDur =
        id === 'crash' && bus === 'sfx' && eff !== 'hall'
          ? Math.min(dc.noiseDur, dc.noiseDur * (0.72 / 1.3))
          : undefined;
      chip.playSample({
        buffer: baked.buffer, at, dur: crashDur, release: 0.08, vol: v * dc.gain,
        bus, space: eff, pan, soft, tier,
      });
      audioSampler.recordBakedHit();
      return;
    }
  }
  audioSampler.recordLiveFallback();
  renderDrumVoice(LIVE_DRUM_SINK, id, dc, at, v, bus, pan, soft, tier, space);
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
  chip.play({ ...DRUM_SINE, d: dur }, { freq: 440, slideTo: 55, at, dur, vol: 0.3 * g, bus, tier });
};

export const subDrop = (at: number, vol = 1, bus: Bus = 'sfx', tier?: SfxTier) => {
  const os = getActiveAudioConfig().drums.oneShots.subDrop;
  if (!os.enabled || os.gain <= 0) return;
  if (!chip.isOffline) {
    const baked = audioSampler.getSubDrop();
    if (baked) {
      chip.playSample({ buffer: baked, at, vol: vol * os.gain, bus, space: 'dry', tier });
      audioSampler.recordBakedHit();
      return;
    }
  }
  audioSampler.recordLiveFallback();
  chip.play({ ...DRUM_WARM_BASS, d: 0.7 }, { freq: 110, slideTo: 30, at, dur: 0.7, vol: 0.85 * vol * os.gain, bus, space: 'dry', tier });
};
