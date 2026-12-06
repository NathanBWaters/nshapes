/**
 * Unified reactive AudioConfig store, MMKV persistence, A/B Factory Compare,
 * live DSP engine sync, and full JSON export/import validation.
 *
 * Leaf module: zero runtime imports from chip/band/instruments/ambience/director
 * (those modules read from `getActiveAudioConfig()` and register live-sync hooks).
 */
import { useEffect, useState } from 'react';
import { LEGACY_FIGHTER_NAME_MAP } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import type {
  AmbienceBiome,
  AmbienceKind,
  ArrangementStyle,
  CueName,
  DrumId,
  Duty,
  EvolutionGroove,
  FighterVoiceId,
  InstrumentId,
  ModeName,
  Patch,
  SfxTier,
  SongId,
  Space,
} from './types';
import {
  AUDIO_CONFIG_SCHEMA_VERSION,
  AUDIO_CONFIG_SECTIONS,
  FACTORY_AUDIO_CONFIG,
  LEGACY_SFX_NAMES,
  SONG_IDS,
  type AmbienceProfileConfig,
  type ArrangementConfig,
  type AudioConfig,
  type AudioConfigSection,
  type BoardAlertKey,
  type CueConfig,
  type DrumConfig,
  type EvolutionOverrideConfig,
  type FighterVoiceConfig,
  type LayerToggleConfig,
  type MusicLayerKey,
  type VolumesConfig,
  type WeaponVoiceConfig,
} from './defaults';

export * from './defaults';

export const AUDIO_CONFIG_STORAGE_KEY = 'nshapes_audio_config_v1';

// ─── Pure Deep Clone & Equality Helpers ─────────────────────────────────────

export const deepClone = <T>(val: T): T => {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => deepClone(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    out[k] = deepClone(v);
  }
  return out as T;
};

export const deepEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const ak = Object.keys(a as Record<string, unknown>);
  const bk = Object.keys(b as Record<string, unknown>);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  return true;
};

// ─── Validation & Sanitization Helpers ──────────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const num = (v: unknown, fallback: number, min: number, max: number): number => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
};

const int = (v: unknown, fallback: number, min: number, max: number): number =>
  Math.round(num(v, fallback, min, max));

const bool = (v: unknown, fallback: boolean): boolean =>
  typeof v === 'boolean' ? v : fallback;

const str = (v: unknown, fallback: string): string =>
  typeof v === 'string' ? v : fallback;

const VALID_DUTIES: readonly Duty[] = [0.125, 0.25, 0.5, 0.75];
const VALID_TIERS: readonly SfxTier[] = ['S', 'A', 'B', 'C'];
const VALID_SPACES: readonly Space[] = ['dry', 'room', 'sfxRoom', 'hall', 'echo'];
const VALID_MODES: readonly ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];
const VALID_OSC: readonly Patch['osc'][] = ['sine', 'triangle', 'sawtooth', 'square', 'pulse', 'wave'];
const VALID_GROOVES: readonly EvolutionGroove[] = ['fourFloor', 'gallop', 'breakbeat', 'march'];
const VALID_STYLES: readonly ArrangementStyle[] = ['battle', 'map', 'title', 'story', 'camp'];
const VALID_NOISE_TYPES: readonly DrumConfig['noiseType'][] = ['bandpass', 'highpass', 'lowpass'];
const VALID_FILTER_TYPES: readonly BiquadFilterType[] = [
  'lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass',
];
const VALID_AMBIENCE_KINDS: readonly AmbienceKind[] = ['meadowAir', 'woodlandBreeze', 'campfire', 'mountainWind'];
const VALID_INST_IDS = new Set<string>(Object.keys(FACTORY_AUDIO_CONFIG.instruments));
const VALID_DRUM_IDS = new Set<string>(Object.keys(FACTORY_AUDIO_CONFIG.drums.voices));

const pickOne = <T>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

const pickInst = (v: unknown, fallback: InstrumentId): InstrumentId =>
  typeof v === 'string' && VALID_INST_IDS.has(v) ? (v as InstrumentId) : fallback;

const pickDrumOrEmpty = (v: unknown, fallback: DrumId | ''): DrumId | '' =>
  v === '' ? '' : typeof v === 'string' && VALID_DRUM_IDS.has(v) ? (v as DrumId) : fallback;

const sanitizeStep16 = (v: unknown, fallback: string, allowedChars: RegExp): string => {
  if (typeof v !== 'string') return fallback;
  const cleaned = v.replace(/\s+/g, '');
  if (cleaned.length === 0) return fallback;
  let out = '';
  for (let i = 0; i < 16; i++) {
    const ch = cleaned[i] ?? '.';
    out += allowedChars.test(ch) ? ch : '.';
  }
  return out;
};

const sanitizeLayer = (v: unknown, fb: LayerToggleConfig, maxGain = 2): LayerToggleConfig => {
  if (!isRecord(v)) return { ...fb };
  return {
    enabled: bool(v.enabled, fb.enabled),
    gain: num(v.gain, fb.gain, 0, maxGain),
  };
};

const sanitizePatch = (v: unknown, fb: Patch): Patch => {
  if (!isRecord(v)) return deepClone(fb);
  const out: Patch = {
    osc: pickOne(v.osc, VALID_OSC, fb.osc),
    a: num(v.a, fb.a, 0.0005, 2),
    d: num(v.d, fb.d, 0.005, 5),
    s: num(v.s, fb.s, 0, 1),
    r: num(v.r, fb.r, 0.005, 5),
    vol: num(v.vol, fb.vol, 0, 1.5),
  };
  if (v.duty !== undefined) out.duty = pickOne(v.duty, VALID_DUTIES, fb.duty ?? 0.5);
  else if (fb.duty !== undefined && out.osc === 'pulse') out.duty = fb.duty;

  if (typeof v.detune === 'number' && Number.isFinite(v.detune)) {
    const dt = num(v.detune, 0, 0, 100);
    if (dt > 0) out.detune = dt;
  } else if (v.detune === undefined && fb.detune !== undefined) {
    out.detune = fb.detune;
  }

  if (typeof v.vibrato === 'number' && Number.isFinite(v.vibrato)) {
    const vib = num(v.vibrato, 0, 0, 0.08);
    if (vib > 0) out.vibrato = vib;
  } else if (v.vibrato === undefined && fb.vibrato !== undefined) {
    out.vibrato = fb.vibrato;
  }

  if (v.space !== undefined) {
    out.space = pickOne(v.space, VALID_SPACES, fb.space ?? 'dry');
  } else if (fb.space !== undefined) {
    out.space = fb.space;
  }

  if (Array.isArray(v.partials)) {
    const clean: [number, number][] = [];
    for (const pair of v.partials) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const ratio = num(pair[0], 0, 0.5, 16);
        const gain = num(pair[1], 0, 0, 1.5);
        if (ratio >= 0.5 && gain > 0) clean.push([ratio, gain]);
      }
    }
    if (clean.length > 0) out.partials = clean.slice(0, 8);
  } else if (v.partials === undefined && fb.partials) {
    out.partials = deepClone(fb.partials);
  }

  if (v.fm === null) {
    // explicitly cleared
  } else if (isRecord(v.fm)) {
    const index = num(v.fm.index, fb.fm?.index ?? 0, 0, 12);
    if (index > 0) {
      out.fm = {
        ratio: num(v.fm.ratio, fb.fm?.ratio ?? 2, 0.25, 16),
        index,
        decay: num(v.fm.decay, fb.fm?.decay ?? 0.1, 0.005, 3),
      };
    }
  } else if (v.fm === undefined && fb.fm) {
    out.fm = { ...fb.fm };
  }

  if (v.lp === null) {
    // explicitly cleared
  } else if (isRecord(v.lp)) {
    const track = bool(v.lp.track, fb.lp?.track ?? false);
    const hz = track
      ? num(v.lp.hz, fb.lp?.hz ?? 3, 0.5, 24)
      : num(v.lp.hz, fb.lp?.hz ?? 2400, 80, 18000);
    const lpObj: NonNullable<Patch['lp']> = { hz };
    if (track) lpObj.track = true;
    const env = num(v.lp.env, fb.lp?.env ?? 0, 0, 12);
    if (env > 0) lpObj.env = env;
    if (v.lp.decay !== undefined || fb.lp?.decay !== undefined) {
      lpObj.decay = num(v.lp.decay, fb.lp?.decay ?? 0.15, 0.005, 3);
    }
    if (v.lp.q !== undefined || fb.lp?.q !== undefined) {
      lpObj.q = num(v.lp.q, fb.lp?.q ?? 0.7, 0.2, 12);
    }
    out.lp = lpObj;
  } else if (v.lp === undefined && fb.lp) {
    out.lp = { ...fb.lp };
  }

  return out;
};

const sanitizeDrum = (v: unknown, fb: DrumConfig): DrumConfig => {
  if (!isRecord(v)) return { ...fb };
  return {
    enabled: bool(v.enabled, fb.enabled),
    gain: num(v.gain, fb.gain, 0, 2),
    pitchStart: num(v.pitchStart, fb.pitchStart, 0, 8000),
    pitchEnd: num(v.pitchEnd, fb.pitchEnd, 0, 8000),
    toneDecay: num(v.toneDecay, fb.toneDecay, 0.005, 3),
    toneVol: num(v.toneVol, fb.toneVol, 0, 2),
    noiseVol: num(v.noiseVol, fb.noiseVol, 0, 2),
    noiseDur: num(v.noiseDur, fb.noiseDur, 0.005, 3),
    noiseFilter: num(v.noiseFilter, fb.noiseFilter, 60, 16000),
    noiseSweepTo: num(v.noiseSweepTo, fb.noiseSweepTo, 0, 16000),
    noiseType: pickOne(v.noiseType, VALID_NOISE_TYPES, fb.noiseType),
    noiseShort: bool(v.noiseShort, fb.noiseShort),
    fmRatio: num(v.fmRatio, fb.fmRatio, 0, 16),
    fmIndex: num(v.fmIndex, fb.fmIndex, 0, 12),
    fmDecay: num(v.fmDecay, fb.fmDecay, 0.005, 2),
    space: v.space === 'default' ? 'default' : pickOne(v.space, VALID_SPACES, fb.space),
  };
};

const sanitizeArrangement = (v: unknown, fb: ArrangementConfig): ArrangementConfig => {
  if (!isRecord(v)) return { ...fb };
  return {
    enabled: bool(v.enabled, fb.enabled),
    bpm: int(v.bpm, fb.bpm, 40, 240),
    key: int(v.key, fb.key, -12, 12),
    mode: pickOne(v.mode, VALID_MODES, fb.mode),
    worldColour: pickInst(v.worldColour, fb.worldColour),
    leadDuty: pickOne(v.leadDuty, VALID_DUTIES, fb.leadDuty),
    leadOctave: int(v.leadOctave, fb.leadOctave, -24, 24),
    leadVibrato: num(v.leadVibrato, fb.leadVibrato, 0, 0.05),
    leadVol: num(v.leadVol, fb.leadVol, 0, 1.5),
    bass: sanitizeStep16(v.bass, fb.bass, /^[R3578.-]$/),
    bassOctave: int(v.bassOctave, fb.bassOctave, 1, 5),
    drums: sanitizeStep16(v.drums, fb.drums, /^[kshoc.]$/),
    arp: bool(v.arp, fb.arp),
    arpDuty: pickOne(v.arpDuty, VALID_DUTIES, fb.arpDuty),
    useB: bool(v.useB, fb.useB),
    sectionB: v.sectionB === 'calm' || v.sectionB === 'battle' ? v.sectionB : fb.sectionB,
    style: pickOne(v.style, VALID_STYLES, fb.style),
  };
};

const sanitizeWeapon = (v: unknown, fb: WeaponVoiceConfig): WeaponVoiceConfig => {
  if (!isRecord(v)) return { ...fb };
  return {
    enabled: bool(v.enabled, fb.enabled),
    riffEnabled: bool(v.riffEnabled, fb.riffEnabled),
    stingEnabled: bool(v.stingEnabled, fb.stingEnabled),
    drumEnabled: bool(v.drumEnabled, fb.drumEnabled),
    gain: num(v.gain, fb.gain, 0, 2),
    inst: pickInst(v.inst, fb.inst),
    octave: int(v.octave, fb.octave, 1, 7),
    pan: num(v.pan, fb.pan, -1, 1),
    riff: sanitizeStep16(v.riff, fb.riff, /^[0-9.-]$/),
    beat: sanitizeStep16(v.beat, fb.beat, /^[xo.]$/),
    drum: pickDrumOrEmpty(v.drum, fb.drum),
    drum2: pickDrumOrEmpty(v.drum2, fb.drum2),
    why: str(v.why, fb.why),
  };
};

const sanitizeCue = (v: unknown, fb: CueConfig): CueConfig => {
  if (!isRecord(v)) return { ...fb };
  const space =
    v.space === 'default'
      ? 'default'
      : pickOne(v.space, VALID_SPACES, fb.space === 'default' ? 'sfxRoom' : fb.space);
  return {
    enabled: bool(v.enabled, fb.enabled),
    gain: num(v.gain, fb.gain, 0, 2),
    tier: pickOne(v.tier, VALID_TIERS, fb.tier),
    immediate: bool(v.immediate, fb.immediate),
    space: v.space === undefined ? fb.space : space,
    pitchShift: int(v.pitchShift, fb.pitchShift, -12, 12),
    speedScale: num(v.speedScale, fb.speedScale, 0.5, 2),
    duckMusicScale: num(v.duckMusicScale, fb.duckMusicScale, 0, 2),
    duckSfxScale: num(v.duckSfxScale, fb.duckSfxScale, 0, 2),
  };
};

const sanitizeAmbienceProfile = (v: unknown, fb: AmbienceProfileConfig): AmbienceProfileConfig => {
  if (!isRecord(v)) return { ...fb };
  return {
    enabled: bool(v.enabled, fb.enabled),
    label: str(v.label, fb.label),
    filterType: pickOne(v.filterType, VALID_FILTER_TYPES, fb.filterType),
    filterHz: num(v.filterHz, fb.filterHz, 80, 12000),
    filterQ: num(v.filterQ, fb.filterQ, 0.2, 12),
    lfoHz: num(v.lfoHz, fb.lfoHz, 0.01, 4),
    lfoDepth: num(v.lfoDepth, fb.lfoDepth, 0, 1),
    gain: num(v.gain, fb.gain, 0, 2),
    crackle: bool(v.crackle, fb.crackle),
    crackleGain: num(v.crackleGain, fb.crackleGain, 0, 2),
    crackleHz: num(v.crackleHz, fb.crackleHz, 400, 10000),
  };
};

const sanitizeEvoOverride = (v: unknown): Partial<EvolutionOverrideConfig> | null => {
  if (!isRecord(v)) return null;
  const out: Partial<EvolutionOverrideConfig> = {};
  if (typeof v.enabled === 'boolean') out.enabled = v.enabled;
  if (typeof v.gain === 'number' && Number.isFinite(v.gain)) out.gain = num(v.gain, 1, 0, 2);
  if (typeof v.lift === 'number' && Number.isFinite(v.lift)) out.lift = int(v.lift, 2, -12, 12);
  if (typeof v.brighten === 'number' && Number.isFinite(v.brighten)) out.brighten = int(v.brighten, 1, -4, 4);
  if (VALID_GROOVES.includes(v.groove as EvolutionGroove)) out.groove = v.groove as EvolutionGroove;
  if (typeof v.leadInst === 'string' && VALID_INST_IDS.has(v.leadInst)) out.leadInst = v.leadInst as InstrumentId;
  if (typeof v.companionInst === 'string' && VALID_INST_IDS.has(v.companionInst)) {
    out.companionInst = v.companionInst as InstrumentId;
  }
  if (Array.isArray(v.fanfare)) {
    const clean = v.fanfare
      .filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
      .map((x) => int(x, 0, -14, 21))
      .slice(0, 16);
    if (clean.length > 0) out.fanfare = clean;
  }
  return Object.keys(out).length > 0 ? out : null;
};

/**
 * Sanitize & merge an untrusted JSON object onto `base` (FACTORY_AUDIO_CONFIG for full
 * snapshots, or current draft for partial overrides). Every value is type-checked and
 * clamped to audio-safe bounds so bad input can never crash Web Audio.
 */
export const sanitizeAudioConfig = (raw: unknown, base: AudioConfig = FACTORY_AUDIO_CONFIG): AudioConfig => {
  const out = deepClone(base);
  if (!isRecord(raw)) return out;

  if (isRecord(raw.soundtrack)) {
    const st = raw.soundtrack;
    out.soundtrack = {
      activeSong: pickOne(st.activeSong, SONG_IDS, out.soundtrack.activeSong),
      dynamicPitchShift: bool(st.dynamicPitchShift, out.soundtrack.dynamicPitchShift),
      sidechainDepth: num(st.sidechainDepth, out.soundtrack.sidechainDepth, 0, 1.5),
      overworldLightSnare: bool(st.overworldLightSnare, out.soundtrack.overworldLightSnare),
      songOverrides: deepClone(out.soundtrack.songOverrides),
    };
    if (isRecord(st.songOverrides)) {
      for (const sid of SONG_IDS) {
        const ov = st.songOverrides[sid];
        const fb = out.soundtrack.songOverrides[sid];
        if (isRecord(ov)) {
          out.soundtrack.songOverrides[sid] = {
            gain: num(ov.gain, fb.gain, 0, 2),
            bpmScale: num(ov.bpmScale, fb.bpmScale, 0.7, 1.35),
          };
        }
      }
    }
  }

  if (isRecord(raw.volumes)) {
    out.volumes = {
      master: num(raw.volumes.master, out.volumes.master, 0, 1),
      music: num(raw.volumes.music, out.volumes.music, 0, 1),
      sfx: num(raw.volumes.sfx, out.volumes.sfx, 0, 1),
      ambience: num(raw.volumes.ambience, out.volumes.ambience, 0, 1),
    };
  }

  if (isRecord(raw.buses)) {
    const tg = isRecord(raw.buses.sfxTierGains) ? raw.buses.sfxTierGains : {};
    out.buses = {
      musicBusGain: num(raw.buses.musicBusGain, out.buses.musicBusGain, 0, 1.5),
      sfxBusGain: num(raw.buses.sfxBusGain, out.buses.sfxBusGain, 0, 1.5),
      ambienceBusGain: num(raw.buses.ambienceBusGain, out.buses.ambienceBusGain, 0, 1),
      sfxTierGains: {
        S: num(tg.S, out.buses.sfxTierGains.S, 0, 2),
        A: num(tg.A, out.buses.sfxTierGains.A, 0, 2),
        B: num(tg.B, out.buses.sfxTierGains.B, 0, 2),
        C: num(tg.C, out.buses.sfxTierGains.C, 0, 2),
      },
      maxVoices: int(raw.buses.maxVoices, out.buses.maxVoices, 8, 128),
      maxOscFreqHz: int(raw.buses.maxOscFreqHz, out.buses.maxOscFreqHz, 1200, 12000),
      foldFreqHz: int(raw.buses.foldFreqHz, out.buses.foldFreqHz, 800, 8000),
    };
  }

  if (isRecord(raw.master)) {
    const m = raw.master;
    out.master = {
      gain: num(m.gain, out.master.gain, 0, 1.5),
      hpfHz: num(m.hpfHz, out.master.hpfHz, 20, 500),
      hpfQ: num(m.hpfQ, out.master.hpfQ, 0.2, 6),
      presenceHz: num(m.presenceHz, out.master.presenceHz, 800, 10000),
      presenceQ: num(m.presenceQ, out.master.presenceQ, 0.2, 6),
      presenceGainDb: num(m.presenceGainDb, out.master.presenceGainDb, -15, 12),
      lpfHz: num(m.lpfHz, out.master.lpfHz, 2000, 20000),
      limiterThreshold: num(m.limiterThreshold, out.master.limiterThreshold, -30, 0),
      limiterKnee: num(m.limiterKnee, out.master.limiterKnee, 0, 30),
      limiterRatio: num(m.limiterRatio, out.master.limiterRatio, 1, 20),
      limiterAttack: num(m.limiterAttack, out.master.limiterAttack, 0.0005, 0.1),
      limiterRelease: num(m.limiterRelease, out.master.limiterRelease, 0.01, 1),
      softClipDrive: num(m.softClipDrive, out.master.softClipDrive, 0.2, 4),
    };
  }

  if (isRecord(raw.musicBalance)) {
    const mb = raw.musicBalance;
    out.musicBalance = {
      pocketHz: num(mb.pocketHz, out.musicBalance.pocketHz, 800, 8000),
      pocketQ: num(mb.pocketQ, out.musicBalance.pocketQ, 0.3, 6),
      pocketGainDb: num(mb.pocketGainDb, out.musicBalance.pocketGainDb, -12, 6),
      chipLeadLpfHz: num(mb.chipLeadLpfHz, out.musicBalance.chipLeadLpfHz, 1000, 18000),
      chipLeadTame: num(mb.chipLeadTame, out.musicBalance.chipLeadTame, 0, 1),
      leadStackDuck: num(mb.leadStackDuck, out.musicBalance.leadStackDuck, 0, 1),
    };
  }

  if (isRecord(raw.space)) {
    const s = raw.space;
    const ms = isRecord(s.musicSends) ? s.musicSends : {};
    const pair = (v: unknown, fb: [number, number]): [number, number] =>
      Array.isArray(v) && v.length >= 2
        ? [num(v[0], fb[0], 0, 1.5), num(v[1], fb[1], 0, 1.5)]
        : [fb[0], fb[1]];
    out.space = {
      hallSeconds: num(s.hallSeconds, out.space.hallSeconds, 0.1, 4.5),
      hallOutGain: num(s.hallOutGain, out.space.hallOutGain, 0, 1.5),
      sfxRoomSeconds: num(s.sfxRoomSeconds, out.space.sfxRoomSeconds, 0.05, 2),
      sfxRoomOutGain: num(s.sfxRoomOutGain, out.space.sfxRoomOutGain, 0, 1.5),
      sfxRoomSendScale: num(s.sfxRoomSendScale, out.space.sfxRoomSendScale, 0, 1),
      sfxHallSendScale: num(s.sfxHallSendScale, out.space.sfxHallSendScale, 0, 1),
      musicEchoFeedback: num(s.musicEchoFeedback, out.space.musicEchoFeedback, 0, 0.85),
      musicEchoFilterHz: num(s.musicEchoFilterHz, out.space.musicEchoFilterHz, 400, 14000),
      musicEchoSteps: num(s.musicEchoSteps, out.space.musicEchoSteps, 0.5, 8),
      musicSends: {
        dry: pair(ms.dry, out.space.musicSends.dry),
        room: pair(ms.room, out.space.musicSends.room),
        hall: pair(ms.hall, out.space.musicSends.hall),
        echo: pair(ms.echo, out.space.musicSends.echo),
      },
    };
  }

  if (isRecord(raw.ducking)) {
    const d = raw.ducking;
    out.ducking = {
      musicDuckScale: num(d.musicDuckScale, out.ducking.musicDuckScale, 0, 2),
      musicDuckReleaseScale: num(d.musicDuckReleaseScale, out.ducking.musicDuckReleaseScale, 0.25, 3),
      sfxDuckScale: num(d.sfxDuckScale, out.ducking.sfxDuckScale, 0, 2),
      sfxDuckReleaseScale: num(d.sfxDuckReleaseScale, out.ducking.sfxDuckReleaseScale, 0.25, 3),
      ambienceDuckScale: num(d.ambienceDuckScale, out.ducking.ambienceDuckScale, 0, 2),
    };
  }

  if (isRecord(raw.musicLayers)) {
    const ml = raw.musicLayers;
    if (isRecord(ml.layers)) {
      for (const k of Object.keys(out.musicLayers.layers) as MusicLayerKey[]) {
        out.musicLayers.layers[k] = sanitizeLayer(ml.layers[k], out.musicLayers.layers[k]);
      }
    }
    out.musicLayers.riffVol = num(ml.riffVol, out.musicLayers.riffVol, 0, 2.5);
    out.musicLayers.riffHeat = num(ml.riffHeat, out.musicLayers.riffHeat, 0, 2);
    if (isRecord(ml.evolutionGrooves)) {
      for (const g of VALID_GROOVES) {
        out.musicLayers.evolutionGrooves[g] = sanitizeStep16(
          ml.evolutionGrooves[g],
          out.musicLayers.evolutionGrooves[g],
          /^[kshoc.]$/
        );
      }
    }
    out.musicLayers.loungeDrums = sanitizeStep16(ml.loungeDrums, out.musicLayers.loungeDrums, /^[kshoc.]$/);
  }

  if (isRecord(raw.director)) {
    const d = raw.director;
    out.director = {
      clockShare: num(d.clockShare, out.director.clockShare, 0.05, 0.8),
      clockSeconds: num(d.clockSeconds, out.director.clockSeconds, 3, 90),
      racingSeconds: num(d.racingSeconds, out.director.racingSeconds, 1, 30),
      finisherHp: num(d.finisherHp, out.director.finisherHp, 0.05, 0.6),
      idleStartMs: int(d.idleStartMs, out.director.idleStartMs, 2000, 60000),
      idleThinMs: int(d.idleThinMs, out.director.idleThinMs, 4000, 90000),
      idleQuietMs: int(d.idleQuietMs, out.director.idleQuietMs, 6000, 120000),
      idleLeadFloor: num(d.idleLeadFloor, out.director.idleLeadFloor, 0, 1),
      idleFilterFloorHz: int(d.idleFilterFloorHz, out.director.idleFilterFloorHz, 800, 18000),
      evolutionFadeMs: int(d.evolutionFadeMs, out.director.evolutionFadeMs, 500, 20000),
      comboTempo: num(d.comboTempo, out.director.comboTempo, 0, 0.1),
      comboTempoCap: num(d.comboTempoCap, out.director.comboTempoCap, 0, 0.4),
      maxTempo: num(d.maxTempo, out.director.maxTempo, 1, 1.6),
      idlePatiencePerTrait: num(d.idlePatiencePerTrait, out.director.idlePatiencePerTrait, 0, 2),
      darkLeadArrangements: Array.isArray(d.darkLeadArrangements)
        ? d.darkLeadArrangements.filter((x): x is string => typeof x === 'string')
        : [...out.director.darkLeadArrangements],
    };
  }

  if (isRecord(raw.statuses)) {
    const st = raw.statuses;
    out.statuses = {
      heartbeat: sanitizeLayer(st.heartbeat, out.statuses.heartbeat),
      lastHeartMuffle: bool(st.lastHeartMuffle, out.statuses.lastHeartMuffle),
      lastHeartDarkMode: bool(st.lastHeartDarkMode, out.statuses.lastHeartDarkMode),
      clockTick: sanitizeLayer(st.clockTick, out.statuses.clockTick),
      clockRace: sanitizeLayer(st.clockRace, out.statuses.clockRace),
      finisherRoll: sanitizeLayer(st.finisherRoll, out.statuses.finisherRoll),
      frozen: sanitizeLayer(st.frozen, out.statuses.frozen),
      idleFade: bool(st.idleFade, out.statuses.idleFade),
      lounge: bool(st.lounge, out.statuses.lounge),
      pauseMuffle: bool(st.pauseMuffle, out.statuses.pauseMuffle),
      evolutionLift: bool(st.evolutionLift, out.statuses.evolutionLift),
      alertCap: int(st.alertCap, out.statuses.alertCap, 0, 6),
      alerts: { ...out.statuses.alerts },
    };
    if (isRecord(st.alerts)) {
      for (const k of Object.keys(out.statuses.alerts) as BoardAlertKey[]) {
        out.statuses.alerts[k] = sanitizeLayer(st.alerts[k], out.statuses.alerts[k]);
      }
    }
  }

  if (isRecord(raw.arrangements)) {
    for (const key of Object.keys(out.arrangements)) {
      out.arrangements[key] = sanitizeArrangement(raw.arrangements[key], out.arrangements[key]);
    }
  }

  if (isRecord(raw.melodies)) {
    out.melodies = {
      introPickup: str(raw.melodies.introPickup, out.melodies.introPickup),
      theme: str(raw.melodies.theme, out.melodies.theme),
      themeB: str(raw.melodies.themeB, out.melodies.themeB),
      themeBattleB: str(raw.melodies.themeBattleB, out.melodies.themeBattleB),
    };
  }

  if (isRecord(raw.weapons)) {
    for (const id of Object.keys(out.weapons)) {
      out.weapons[id] = sanitizeWeapon(raw.weapons[id], out.weapons[id]);
    }
  }

  if (isRecord(raw.evolutions)) {
    const ev = raw.evolutions;
    out.evolutions.enabled = bool(ev.enabled, out.evolutions.enabled);
    out.evolutions.fanfareGain = num(ev.fanfareGain, out.evolutions.fanfareGain, 0, 2);
    out.evolutions.layerGain = num(ev.layerGain, out.evolutions.layerGain, 0, 2);
    if (isRecord(ev.overrides)) {
      const clean: Record<string, Partial<EvolutionOverrideConfig>> = {};
      for (const [id, ov] of Object.entries(ev.overrides)) {
        const sanitized = sanitizeEvoOverride(ov);
        if (sanitized) clean[id] = sanitized;
      }
      out.evolutions.overrides = clean;
    }
  }

  if (isRecord(raw.payouts)) {
    const p = raw.payouts;
    const tg = Array.isArray(p.tierGains) ? p.tierGains : [];
    const hs = Array.isArray(p.hitSizes) ? p.hitSizes : [];
    out.payouts = {
      enabled: bool(p.enabled, out.payouts.enabled),
      tierGains: [
        num(tg[0], out.payouts.tierGains[0], 0, 2),
        num(tg[1], out.payouts.tierGains[1], 0, 2),
        num(tg[2], out.payouts.tierGains[2], 0, 2),
        num(tg[3], out.payouts.tierGains[3], 0, 2),
      ],
      hitSizes: [
        int(hs[0], out.payouts.hitSizes[0], 1, 500),
        int(hs[1], out.payouts.hitSizes[1], 1, 500),
        int(hs[2], out.payouts.hitSizes[2], 1, 500),
      ],
      jackpotChain: int(p.jackpotChain, out.payouts.jackpotChain, 1, 20),
      maxChain: int(p.maxChain, out.payouts.maxChain, 1, 32),
      soundAfterPictureMs: int(p.soundAfterPictureMs, out.payouts.soundAfterPictureMs, 0, 120),
    };
  }

  if (isRecord(raw.cues)) {
    for (const name of Object.keys(out.cues) as CueName[]) {
      out.cues[name] = sanitizeCue(raw.cues[name], out.cues[name]);
    }
  }

  if (isRecord(raw.legacySfx)) {
    for (const name of LEGACY_SFX_NAMES) {
      out.legacySfx[name] = sanitizeLayer(raw.legacySfx[name], out.legacySfx[name]);
    }
  }

  if (isRecord(raw.fighters)) {
    const f = raw.fighters;
    out.fighters.enabled = bool(f.enabled, out.fighters.enabled);
    out.fighters.cooldownMs = int(f.cooldownMs, out.fighters.cooldownMs, 0, 10000);
    if (isRecord(f.voices)) {
      for (const id of Object.keys(out.fighters.voices) as FighterVoiceId[]) {
        const legacyKey = Object.entries(LEGACY_FIGHTER_NAME_MAP).find(([, next]) => next === id)?.[0];
        const fv = f.voices[id] ?? (legacyKey ? f.voices[legacyKey] : undefined);
        const fb = out.fighters.voices[id];
        if (isRecord(fv)) {
          const sec =
            typeof fv.secondary === 'string' &&
            (VALID_INST_IDS.has(fv.secondary) || VALID_DRUM_IDS.has(fv.secondary))
              ? (fv.secondary as InstrumentId | DrumId)
              : fb.secondary;
          out.fighters.voices[id] = {
            enabled: bool(fv.enabled, fb.enabled),
            gain: num(fv.gain, fb.gain, 0, 2),
            pan: num(fv.pan, fb.pan, -1, 1),
            primaryInst: pickInst(fv.primaryInst, fb.primaryInst),
            secondary: sec,
          } satisfies FighterVoiceConfig;
        }
      }
    }
  }

  if (isRecord(raw.instruments)) {
    for (const id of Object.keys(out.instruments) as InstrumentId[]) {
      out.instruments[id] = sanitizePatch(raw.instruments[id], out.instruments[id]);
    }
  }

  if (isRecord(raw.drums)) {
    if (isRecord(raw.drums.voices)) {
      for (const id of Object.keys(out.drums.voices) as DrumId[]) {
        out.drums.voices[id] = sanitizeDrum(raw.drums.voices[id], out.drums.voices[id]);
      }
    }
    if (isRecord(raw.drums.oneShots)) {
      out.drums.oneShots = {
        riser: sanitizeLayer(raw.drums.oneShots.riser, out.drums.oneShots.riser),
        downlifter: sanitizeLayer(raw.drums.oneShots.downlifter, out.drums.oneShots.downlifter),
        subDrop: sanitizeLayer(raw.drums.oneShots.subDrop, out.drums.oneShots.subDrop),
      };
    }
  }

  if (isRecord(raw.ambience)) {
    const amb = raw.ambience;
    out.ambience.enabled = bool(amb.enabled, out.ambience.enabled);
    if (isRecord(amb.profiles)) {
      for (const kind of VALID_AMBIENCE_KINDS) {
        out.ambience.profiles[kind] = sanitizeAmbienceProfile(amb.profiles[kind], out.ambience.profiles[kind]);
      }
    }
    if (isRecord(amb.biomeMap)) {
      for (const biome of Object.keys(out.ambience.biomeMap) as AmbienceBiome[]) {
        out.ambience.biomeMap[biome] = pickOne(amb.biomeMap[biome], VALID_AMBIENCE_KINDS, out.ambience.biomeMap[biome]);
      }
    }
  }

  return out;
};

// ─── Storage & Reactive Store ───────────────────────────────────────────────

const loadSavedFromStorage = (): AudioConfig => {
  if (!hasMmkv(storage, 'string')) return deepClone(FACTORY_AUDIO_CONFIG);
  try {
    const raw = storage.getString(AUDIO_CONFIG_STORAGE_KEY);
    if (!raw) return deepClone(FACTORY_AUDIO_CONFIG);
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeAudioConfig(parsed, FACTORY_AUDIO_CONFIG);
  } catch {
    return deepClone(FACTORY_AUDIO_CONFIG);
  }
};

const writeSavedToStorage = (cfg: AudioConfig): void => {
  if (!hasMmkv(storage, 'string')) return;
  try {
    storage.set(AUDIO_CONFIG_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    /* ignore storage write errors */
  }
};

export interface AudioConfigSnapshot {
  draft: AudioConfig;
  saved: AudioConfig;
  active: AudioConfig;
  isDirty: boolean;
  comparingFactory: boolean;
  modifiedSections: AudioConfigSection[];
  version: number;
}

type EngineSyncFn = (cfg: AudioConfig) => void;
type StoreListener = (snap: AudioConfigSnapshot) => void;

const engineSyncs = new Set<EngineSyncFn>();
const listeners = new Set<StoreListener>();

let savedConfig: AudioConfig = loadSavedFromStorage();
let draftConfig: AudioConfig = deepClone(savedConfig);
let comparingFactory = false;
let offlineOverrideConfig: AudioConfig | null = null;
let storeVersion = 0;

/** Active config currently driving audio synthesis (offline override, else FACTORY when A/B Compare is ON, else live draft). */
export const getActiveAudioConfig = (): AudioConfig =>
  offlineOverrideConfig ?? (comparingFactory ? FACTORY_AUDIO_CONFIG : draftConfig);

/**
 * Temporarily override `getActiveAudioConfig()` during an offline render pass
 * without notifying React UI subscribers or mutating the live hardware AudioContext.
 */
export const withOfflineAudioConfig = async <T>(
  cfg: AudioConfig,
  fn: () => Promise<T>
): Promise<T> => {
  const prev = offlineOverrideConfig;
  offlineOverrideConfig = cfg;
  try {
    return await fn();
  } finally {
    offlineOverrideConfig = prev;
  }
};

/**
 * Synchronous counterpart to `withOfflineAudioConfig`: ensures the global config
 * override is restored BEFORE any async `OfflineAudioContext.startRendering()` await.
 */
export const withOfflineAudioConfigSync = <T>(cfg: AudioConfig, fn: () => T): T => {
  const prev = offlineOverrideConfig;
  offlineOverrideConfig = cfg;
  try {
    return fn();
  } finally {
    offlineOverrideConfig = prev;
  }
};

export const getDraftAudioConfig = (): AudioConfig => draftConfig;
export const getSavedAudioConfig = (): AudioConfig => savedConfig;
export const isComparingFactory = (): boolean => comparingFactory;
export const isAudioConfigDirty = (): boolean => !deepEqual(draftConfig, savedConfig);

export const getModifiedSections = (cfg: AudioConfig = draftConfig): AudioConfigSection[] =>
  AUDIO_CONFIG_SECTIONS.filter((sec) => !deepEqual(cfg[sec], FACTORY_AUDIO_CONFIG[sec]));

export const getAudioConfigSnapshot = (): AudioConfigSnapshot => ({
  draft: draftConfig,
  saved: savedConfig,
  active: getActiveAudioConfig(),
  isDirty: !deepEqual(draftConfig, savedConfig),
  comparingFactory,
  modifiedSections: getModifiedSections(draftConfig),
  version: storeVersion,
});

const broadcast = () => {
  storeVersion += 1;
  const active = getActiveAudioConfig();
  engineSyncs.forEach((fn) => {
    try {
      fn(active);
    } catch {
      /* ignore DSP sync errors */
    }
  });
  const snap = getAudioConfigSnapshot();
  listeners.forEach((fn) => {
    try {
      fn(snap);
    } catch {
      /* ignore React listener errors */
    }
  });
};

/** Register a live audio engine sync hook (used by chip, ambience, band, nativeBridge). */
export const registerAudioEngineSync = (fn: EngineSyncFn): (() => void) => {
  engineSyncs.add(fn);
  return () => {
    engineSyncs.delete(fn);
  };
};

export const subscribeAudioConfig = (listener: StoreListener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Replace the live draft configuration cleanly (sanitized against FACTORY_AUDIO_CONFIG). */
export const replaceAudioConfig = (nextCfg: AudioConfig, opts: { save?: boolean } = {}): AudioConfig => {
  const sanitized = sanitizeAudioConfig(nextCfg, FACTORY_AUDIO_CONFIG);
  draftConfig = sanitized;
  if (comparingFactory) comparingFactory = false;
  if (opts.save) {
    savedConfig = deepClone(sanitized);
    writeSavedToStorage(savedConfig);
  }
  broadcast();
  return draftConfig;
};

/** Update the live draft configuration (applies instantaneously to the live synth). */
export const updateAudioConfig = (mutator: (draft: AudioConfig) => void): AudioConfig => {
  const next = deepClone(draftConfig);
  mutator(next);
  draftConfig = next;
  // Exiting A/B compare automatically when the user edits a control so they hear their tweak
  if (comparingFactory) comparingFactory = false;
  broadcast();
  return draftConfig;
};

/** Update a player volume slider (0..1) and optionally persist immediately (used by SettingsSheet). */
export const setAudioVolume = (
  key: keyof VolumesConfig,
  value: number,
  opts: { persist?: boolean } = {}
): void => {
  if (!Number.isFinite(value)) return;
  const clamped = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
  draftConfig = deepClone(draftConfig);
  draftConfig.volumes[key] = clamped;
  if (comparingFactory) comparingFactory = false;
  if (opts.persist) {
    savedConfig = deepClone(savedConfig);
    savedConfig.volumes[key] = clamped;
    writeSavedToStorage(savedConfig);
  }
  broadcast();
};

/** Switch active soundtrack song ('classic' or one of the 5 playlist-inspired synthwave songs). */
export const setActiveSong = (
  songId: SongId,
  opts: { persist?: boolean } = {}
): void => {
  const valid = pickOne(songId, SONG_IDS, FACTORY_AUDIO_CONFIG.soundtrack.activeSong);
  draftConfig = deepClone(draftConfig);
  draftConfig.soundtrack.activeSong = valid;
  if (comparingFactory) comparingFactory = false;
  if (opts.persist) {
    savedConfig = deepClone(savedConfig);
    savedConfig.soundtrack.activeSong = valid;
    writeSavedToStorage(savedConfig);
  }
  broadcast();
};

/** Toggle optional dynamic pitch/key shifts during combos & evolutions. */
export const setDynamicPitchShift = (
  enabled: boolean,
  opts: { persist?: boolean } = {}
): void => {
  draftConfig = deepClone(draftConfig);
  draftConfig.soundtrack.dynamicPitchShift = Boolean(enabled);
  if (comparingFactory) comparingFactory = false;
  if (opts.persist) {
    savedConfig = deepClone(savedConfig);
    savedConfig.soundtrack.dynamicPitchShift = Boolean(enabled);
    writeSavedToStorage(savedConfig);
  }
  broadcast();
};

/** Toggle light beat-2 & beat-4 brush snare on overworld calm screens. */
export const setOverworldLightSnare = (
  enabled: boolean,
  opts: { persist?: boolean } = {}
): void => {
  draftConfig = deepClone(draftConfig);
  draftConfig.soundtrack.overworldLightSnare = Boolean(enabled);
  if (comparingFactory) comparingFactory = false;
  if (opts.persist) {
    savedConfig = deepClone(savedConfig);
    savedConfig.soundtrack.overworldLightSnare = Boolean(enabled);
    writeSavedToStorage(savedConfig);
  }
  broadcast();
};

/** Toggle instant A/B Compare between Factory Defaults and the user's draft edits. */
export const setComparingFactory = (on: boolean): void => {
  if (comparingFactory === on) return;
  comparingFactory = on;
  broadcast();
};

/** Save the current draft to MMKV as the player's persistent configuration. */
export const saveAudioConfig = (): void => {
  savedConfig = deepClone(draftConfig);
  writeSavedToStorage(savedConfig);
  broadcast();
};

/** Discard unsaved edits and restore the last saved configuration. */
export const revertAudioConfig = (): void => {
  draftConfig = deepClone(savedConfig);
  comparingFactory = false;
  broadcast();
};

/** Reset the entire draft (or a single section) back to Factory Defaults (does not auto-save unless `save` is true). */
export const resetAudioConfig = (opts: { save?: boolean } = {}): void => {
  draftConfig = deepClone(FACTORY_AUDIO_CONFIG);
  comparingFactory = false;
  if (opts.save) {
    savedConfig = deepClone(FACTORY_AUDIO_CONFIG);
    writeSavedToStorage(savedConfig);
  }
  broadcast();
};

export const resetAudioConfigSection = (section: AudioConfigSection): void => {
  const next = deepClone(draftConfig);
  (next as unknown as Record<string, unknown>)[section] = deepClone(FACTORY_AUDIO_CONFIG[section]);
  draftConfig = next;
  comparingFactory = false;
  broadcast();
};

/** Export the full active draft configuration as clean formatted JSON. */
export const exportAudioConfigJson = (pretty = true): string =>
  JSON.stringify(draftConfig, null, pretty ? 2 : 0);

export interface ImportAudioConfigResult {
  ok: boolean;
  error?: string;
  changedSections?: AudioConfigSection[];
  mode?: 'full' | 'partial';
}

/**
 * Validate and apply pasted JSON (supports full schemaVersion: 1 snapshots AND partial JSON snippets).
 */
export const importAudioConfigJson = (
  rawText: string,
  opts: { save?: boolean } = {}
): ImportAudioConfigResult => {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, error: 'Paste JSON before importing.' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
    return { ok: false, error: `Invalid JSON: ${msg}` };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'JSON root must be an object ({ ... }).' };
  }
  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== AUDIO_CONFIG_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported schemaVersion "${String(parsed.schemaVersion)}" (expected ${AUDIO_CONFIG_SCHEMA_VERSION}).`,
    };
  }
  const recognized = AUDIO_CONFIG_SECTIONS.filter((sec) => sec in parsed);
  if (recognized.length === 0) {
    return {
      ok: false,
      error: 'No recognized audio config sections found (expected volumes, master, weapons, cues, etc.).',
    };
  }
  const isFull = parsed.schemaVersion === AUDIO_CONFIG_SCHEMA_VERSION && recognized.length >= 10;
  const base = isFull ? FACTORY_AUDIO_CONFIG : draftConfig;
  const sanitized = sanitizeAudioConfig(parsed, base);
  draftConfig = sanitized;
  comparingFactory = false;
  if (opts.save) {
    savedConfig = deepClone(sanitized);
    writeSavedToStorage(savedConfig);
  }
  broadcast();
  return {
    ok: true,
    changedSections: getModifiedSections(draftConfig),
    mode: isFull ? 'full' : 'partial',
  };
};

/** Reload saved config from MMKV (e.g., after external storage restore or tests). */
export const reloadAudioConfigFromStorage = (): void => {
  savedConfig = loadSavedFromStorage();
  draftConfig = deepClone(savedConfig);
  comparingFactory = false;
  broadcast();
};

/** Test helper: cleanly reset both draft & saved state to FACTORY_AUDIO_CONFIG and clear MMKV key. */
export const resetAudioConfigForTests = (): void => {
  if (hasMmkv(storage, 'string')) {
    safeStorageRemove(storage, AUDIO_CONFIG_STORAGE_KEY);
  }
  savedConfig = deepClone(FACTORY_AUDIO_CONFIG);
  draftConfig = deepClone(FACTORY_AUDIO_CONFIG);
  comparingFactory = false;
  broadcast();
};

/** React hook subscribing cleanly to AudioConfig changes. */
export const useAudioConfig = (): AudioConfigSnapshot => {
  const [snap, setSnap] = useState<AudioConfigSnapshot>(() => getAudioConfigSnapshot());
  useEffect(() => {
    setSnap(getAudioConfigSnapshot());
    return subscribeAudioConfig(setSnap);
  }, []);
  return snap;
};

export const AudioConfigStore = {
  getActive: getActiveAudioConfig,
  getDraft: getDraftAudioConfig,
  getSaved: getSavedAudioConfig,
  getSnapshot: getAudioConfigSnapshot,
  isDirty: isAudioConfigDirty,
  isComparingFactory,
  setComparingFactory,
  getModifiedSections,
  update: updateAudioConfig,
  replace: replaceAudioConfig,
  withOfflineOverride: withOfflineAudioConfig,
  setVolume: setAudioVolume,
  setActiveSong,
  setDynamicPitchShift,
  setOverworldLightSnare,
  save: saveAudioConfig,
  revert: revertAudioConfig,
  reset: resetAudioConfig,
  resetSection: resetAudioConfigSection,
  exportJson: exportAudioConfigJson,
  importJson: importAudioConfigJson,
  reload: reloadAudioConfigFromStorage,
  subscribe: subscribeAudioConfig,
};
