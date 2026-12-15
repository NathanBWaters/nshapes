/**
 * Unified reactive AudioConfig store, MMKV persistence, A/B Factory Compare,
 * live DSP engine sync, and full JSON export/import validation.
 * Leaf module: zero runtime imports from chip/band/instruments/ambience/director.
 */
import { useEffect, useState } from 'react';
import { LEGACY_FIGHTER_NAME_MAP } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';
import { hasMmkv, safeStorageRemove } from '@/utils/storageHelpers';
import type {
  AmbienceBiome, AmbienceKind, ArrangementStyle, CueName, DrumId, Duty,
  EvolutionGroove, FighterVoiceId, InstrumentId, ModeName, Patch, SfxTier, SongId, Space,
} from './types';
import {
  AUDIO_CONFIG_SCHEMA_VERSION, AUDIO_CONFIG_SECTIONS, FACTORY_AUDIO_CONFIG, LEGACY_SFX_NAMES, SONG_IDS,
  type AmbienceProfileConfig, type ArrangementConfig, type AudioConfig, type AudioConfigSection,
  type BoardAlertKey, type BusesConfig, type CueConfig, type DirectorConfig, type DrumConfig,
  type DuckingConfig, type EvolutionOverrideConfig, type EvolutionsConfig, type FighterVoiceConfig,
  type LayerToggleConfig, type MasterBusConfig, type MusicBalanceConfig, type MusicLayerKey,
  type PayoutsConfig, type SoundtrackConfig, type SpaceConfig, type StatusesConfig, type VolumesConfig, type WeaponVoiceConfig,
} from './defaults';

export * from './defaults';
export const AUDIO_CONFIG_STORAGE_KEY = 'trioevo_audio_config_v1';

// ─── Pure Deep Clone & Equality Helpers ─────────────────────────────────────

export const deepClone = <T>(val: T): T => {
  if (val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => deepClone(item)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) out[k] = deepClone(v);
  return out as T;
};

export const deepEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  const ak = Object.keys(a as Record<string, unknown>), bk = Object.keys(b as Record<string, unknown>);
  return ak.length === bk.length && ak.every(
    (k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])
  );
};

// ─── Schema-Driven Validation & Sanitization ────────────────────────────────

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fb: number, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
const int = (v: unknown, fb: number, min: number, max: number): number => Math.round(num(v, fb, min, max));
const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);
const str = (v: unknown, fb: string): string => (typeof v === 'string' ? v : fb);
const pickOne = <T>(v: unknown, allowed: readonly T[], fb: T): T => (allowed.includes(v as T) ? (v as T) : fb);

const VALID_DUTIES: readonly Duty[] = [0.125, 0.25, 0.5, 0.75];
const VALID_TIERS: readonly SfxTier[] = ['S', 'A', 'B', 'C'];
const VALID_SPACES: readonly Space[] = ['dry', 'room', 'sfxRoom', 'hall', 'echo'];
const VALID_MODES: readonly ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];
const VALID_OSC: readonly Patch['osc'][] = ['sine', 'triangle', 'sawtooth', 'square', 'pulse', 'wave'];
const VALID_GROOVES: readonly EvolutionGroove[] = ['fourFloor', 'gallop', 'breakbeat', 'march'];
const VALID_STYLES: readonly ArrangementStyle[] = ['battle', 'map', 'title', 'story', 'camp'];
const VALID_NOISE_TYPES: readonly DrumConfig['noiseType'][] = ['bandpass', 'highpass', 'lowpass'];
const VALID_FILTER_TYPES: readonly BiquadFilterType[] = ['lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass'];
const VALID_AMBIENCE_KINDS: readonly AmbienceKind[] = ['meadowAir', 'woodlandBreeze', 'campfire', 'mountainWind'];
const VALID_INST_IDS = new Set<string>(Object.keys(FACTORY_AUDIO_CONFIG.instruments));
const VALID_DRUM_IDS = new Set<string>(Object.keys(FACTORY_AUDIO_CONFIG.drums.voices));

const pickInst = (v: unknown, fb: InstrumentId): InstrumentId => typeof v === 'string' && VALID_INST_IDS.has(v) ? (v as InstrumentId) : fb;
const pickDrumOrEmpty = (v: unknown, fb: DrumId | ''): DrumId | '' => v === '' ? '' : typeof v === 'string' && VALID_DRUM_IDS.has(v) ? (v as DrumId) : fb;
const sanitizeStep16 = (v: unknown, fb: string, allowed: RegExp): string => {
  if (typeof v !== 'string') return fb;
  const cleaned = v.replace(/\s+/g, '');
  if (!cleaned.length) return fb;
  let out = '';
  for (let i = 0; i < 16; i++) { const ch = cleaned[i] ?? '.'; out += allowed.test(ch) ? ch : '.'; }
  return out;
};
const sanitizeLayer = (v: unknown, fb: LayerToggleConfig, maxGain = 2): LayerToggleConfig =>
  isRecord(v) ? { enabled: bool(v.enabled, fb.enabled), gain: num(v.gain, fb.gain, 0, maxGain) } : { ...fb };

type FieldSpec =
  | ['n', number, number] | ['i', number, number] | ['b'] | ['s'] | ['one', readonly unknown[]]
  | ['inst'] | ['drum'] | ['step', RegExp] | ['layer', number?] | ['spaceOpt'];

const sanitizeObj = <T extends object>(raw: unknown, fb: T, specs: Partial<Record<keyof T, FieldSpec>>): T => {
  const out = { ...fb } as Record<string, unknown>;
  if (!isRecord(raw)) return out as T;
  const base = fb as Record<string, unknown>;
  for (const [k, spec] of Object.entries(specs) as [string, FieldSpec | undefined][]) {
    if (!spec) continue;
    const v = raw[k], d = base[k];
    switch (spec[0]) {
      case 'n': out[k] = num(v, d as number, spec[1], spec[2]); break;
      case 'i': out[k] = int(v, d as number, spec[1], spec[2]); break;
      case 'b': out[k] = bool(v, d as boolean); break;
      case 's': out[k] = str(v, d as string); break;
      case 'one': out[k] = pickOne(v, spec[1], d); break;
      case 'inst': out[k] = pickInst(v, d as InstrumentId); break;
      case 'drum': out[k] = pickDrumOrEmpty(v, d as DrumId | ''); break;
      case 'step': out[k] = sanitizeStep16(v, d as string, spec[1]); break;
      case 'layer': out[k] = sanitizeLayer(v, d as LayerToggleConfig, spec[1]); break;
      case 'spaceOpt': out[k] = v === 'default' ? 'default' : pickOne(v, VALID_SPACES, d as Space | 'default'); break;
    }
  }
  return out as T;
};

const sanitizeMap = <V>(raw: unknown, target: Record<string, V>, fn: (v: unknown, fb: V) => V, keys = Object.keys(target)) => {
  if (!isRecord(raw)) return;
  for (const k of keys) target[k] = fn(raw[k], target[k]);
};

const RE_DRUMS = /^[kshoc.]$/;
const SOUNDTRACK_SPEC: Partial<Record<keyof SoundtrackConfig, FieldSpec>> = {
  activeSong: ['one', SONG_IDS], dynamicPitchShift: ['b'], sidechainDepth: ['n', 0, 1.5], overworldLightSnare: ['b'],
};
const VOLUMES_SPEC: Record<keyof VolumesConfig, FieldSpec> = { master: ['n', 0, 1], music: ['n', 0, 1], sfx: ['n', 0, 1], ambience: ['n', 0, 1] };
const BUSES_SPEC: Partial<Record<keyof BusesConfig, FieldSpec>> = {
  musicBusGain: ['n', 0, 1.5], sfxBusGain: ['n', 0, 1.5], ambienceBusGain: ['n', 0, 1],
  maxVoices: ['i', 8, 128], maxOscFreqHz: ['i', 1200, 12000], foldFreqHz: ['i', 800, 8000],
};
const MASTER_SPEC: Record<keyof MasterBusConfig, FieldSpec> = {
  gain: ['n', 0, 1.5], hpfHz: ['n', 20, 500], hpfQ: ['n', 0.2, 6], presenceHz: ['n', 800, 10000],
  presenceQ: ['n', 0.2, 6], presenceGainDb: ['n', -15, 12], lpfHz: ['n', 2000, 20000],
  limiterThreshold: ['n', -30, 0], limiterKnee: ['n', 0, 30], limiterRatio: ['n', 1, 20],
  limiterAttack: ['n', 0.0005, 0.1], limiterRelease: ['n', 0.01, 1], softClipDrive: ['n', 0.2, 4],
};
const MUSIC_BAL_SPEC: Record<keyof MusicBalanceConfig, FieldSpec> = {
  pocketHz: ['n', 800, 8000], pocketQ: ['n', 0.3, 6], pocketGainDb: ['n', -12, 6],
  chipLeadLpfHz: ['n', 1000, 18000], chipLeadTame: ['n', 0, 1], leadStackDuck: ['n', 0, 1],
};
const SPACE_SPEC: Partial<Record<keyof SpaceConfig, FieldSpec>> = {
  hallSeconds: ['n', 0.1, 4.5], hallOutGain: ['n', 0, 1.5], sfxRoomSeconds: ['n', 0.05, 2], sfxRoomOutGain: ['n', 0, 1.5],
  sfxRoomSendScale: ['n', 0, 1], sfxHallSendScale: ['n', 0, 1], musicEchoFeedback: ['n', 0, 0.85],
  musicEchoFilterHz: ['n', 400, 14000], musicEchoSteps: ['n', 0.5, 8],
};
const DUCKING_SPEC: Record<keyof DuckingConfig, FieldSpec> = {
  musicDuckScale: ['n', 0, 2], musicDuckReleaseScale: ['n', 0.25, 3],
  sfxDuckScale: ['n', 0, 2], sfxDuckReleaseScale: ['n', 0.25, 3], ambienceDuckScale: ['n', 0, 2],
};
const DIRECTOR_SPEC: Partial<Record<keyof DirectorConfig, FieldSpec>> = {
  clockShare: ['n', 0.05, 0.8], clockSeconds: ['n', 3, 90], racingSeconds: ['n', 1, 30], finisherHp: ['n', 0.05, 0.6],
  idleStartMs: ['i', 2000, 60000], idleThinMs: ['i', 4000, 90000], idleQuietMs: ['i', 6000, 120000],
  idleLeadFloor: ['n', 0, 1], idleFilterFloorHz: ['i', 800, 18000], evolutionFadeMs: ['i', 500, 20000],
  comboTempo: ['n', 0, 0.1], comboTempoCap: ['n', 0, 0.4], maxTempo: ['n', 1, 1.6], idlePatiencePerTrait: ['n', 0, 2],
};
const STATUSES_SPEC: Partial<Record<keyof StatusesConfig, FieldSpec>> = {
  heartbeat: ['layer'], lastHeartMuffle: ['b'], lastHeartDarkMode: ['b'], clockTick: ['layer'], clockRace: ['layer'],
  finisherRoll: ['layer'], frozen: ['layer'], idleFade: ['b'], lounge: ['b'], pauseMuffle: ['b'], evolutionLift: ['b'], alertCap: ['i', 0, 6],
};
const ARR_SPEC: Record<keyof ArrangementConfig, FieldSpec> = {
  enabled: ['b'], bpm: ['i', 40, 240], key: ['i', -12, 12], mode: ['one', VALID_MODES], worldColour: ['inst'],
  leadDuty: ['one', VALID_DUTIES], leadOctave: ['i', -24, 24], leadVibrato: ['n', 0, 0.05], leadVol: ['n', 0, 1.5],
  bass: ['step', /^[R3578.-]$/], bassOctave: ['i', 1, 5], drums: ['step', RE_DRUMS], arp: ['b'],
  arpDuty: ['one', VALID_DUTIES], useB: ['b'], sectionB: ['one', ['calm', 'battle']], style: ['one', VALID_STYLES],
};
const WEAPON_SPEC: Record<keyof WeaponVoiceConfig, FieldSpec> = {
  enabled: ['b'], riffEnabled: ['b'], stingEnabled: ['b'], drumEnabled: ['b'], gain: ['n', 0, 2],
  inst: ['inst'], octave: ['i', 1, 7], pan: ['n', -1, 1], riff: ['step', /^[0-9.-]$/], beat: ['step', /^[xo.]$/],
  drum: ['drum'], drum2: ['drum'], why: ['s'],
};
const EVO_SPEC: Partial<Record<keyof EvolutionsConfig, FieldSpec>> = { enabled: ['b'], fanfareGain: ['n', 0, 2], layerGain: ['n', 0, 2] };
const PAYOUTS_SPEC: Partial<Record<keyof PayoutsConfig, FieldSpec>> = {
  enabled: ['b'], jackpotChain: ['i', 1, 20], maxChain: ['i', 1, 32], soundAfterPictureMs: ['i', 0, 120],
};
const CUE_SPEC: Partial<Record<keyof CueConfig, FieldSpec>> = {
  enabled: ['b'], gain: ['n', 0, 2], tier: ['one', VALID_TIERS], immediate: ['b'],
  pitchShift: ['i', -12, 12], speedScale: ['n', 0.5, 2], duckMusicScale: ['n', 0, 2], duckSfxScale: ['n', 0, 2],
};
const DRUM_SPEC: Record<keyof DrumConfig, FieldSpec> = {
  enabled: ['b'], gain: ['n', 0, 2], pitchStart: ['n', 0, 8000], pitchEnd: ['n', 0, 8000],
  toneDecay: ['n', 0.005, 3], toneVol: ['n', 0, 2], noiseVol: ['n', 0, 2], noiseDur: ['n', 0.005, 3],
  noiseFilter: ['n', 60, 16000], noiseSweepTo: ['n', 0, 16000], noiseType: ['one', VALID_NOISE_TYPES],
  noiseShort: ['b'], fmRatio: ['n', 0, 16], fmIndex: ['n', 0, 12], fmDecay: ['n', 0.005, 2], space: ['spaceOpt'],
};
const AMB_PROFILE_SPEC: Record<keyof AmbienceProfileConfig, FieldSpec> = {
  enabled: ['b'], label: ['s'], filterType: ['one', VALID_FILTER_TYPES], filterHz: ['n', 80, 12000],
  filterQ: ['n', 0.2, 12], lfoHz: ['n', 0.01, 4], lfoDepth: ['n', 0, 1], gain: ['n', 0, 2],
  crackle: ['b'], crackleGain: ['n', 0, 2], crackleHz: ['n', 400, 10000],
};

const sanitizePatch = (v: unknown, fb: Patch): Patch => {
  if (!isRecord(v)) return deepClone(fb);
  const out: Patch = {
    osc: pickOne(v.osc, VALID_OSC, fb.osc), a: num(v.a, fb.a, 0.0005, 2), d: num(v.d, fb.d, 0.005, 5),
    s: num(v.s, fb.s, 0, 1), r: num(v.r, fb.r, 0.005, 5), vol: num(v.vol, fb.vol, 0, 1.5),
  };
  if (v.duty !== undefined) out.duty = pickOne(v.duty, VALID_DUTIES, fb.duty ?? 0.5);
  else if (fb.duty !== undefined && out.osc === 'pulse') out.duty = fb.duty;
  const optPos = (val: unknown, d: number | undefined, max: number) =>
    typeof val === 'number' && Number.isFinite(val) ? (num(val, 0, 0, max) || undefined) : val === undefined ? d : undefined;
  const dt = optPos(v.detune, fb.detune, 100); if (dt !== undefined) out.detune = dt;
  const vib = optPos(v.vibrato, fb.vibrato, 0.08); if (vib !== undefined) out.vibrato = vib;
  if (v.space !== undefined) out.space = pickOne(v.space, VALID_SPACES, fb.space ?? 'dry');
  else if (fb.space !== undefined) out.space = fb.space;
  if (Array.isArray(v.partials)) {
    const clean: [number, number][] = [];
    for (const pair of v.partials) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const r = num(pair[0], 0, 0.5, 16), g = num(pair[1], 0, 0, 1.5);
        if (r >= 0.5 && g > 0) clean.push([r, g]);
      }
    }
    if (clean.length > 0) out.partials = clean.slice(0, 8);
  } else if (v.partials === undefined && fb.partials) out.partials = deepClone(fb.partials);
  if (v.fm !== null) {
    if (isRecord(v.fm)) {
      const index = num(v.fm.index, fb.fm?.index ?? 0, 0, 12);
      if (index > 0) out.fm = { ratio: num(v.fm.ratio, fb.fm?.ratio ?? 2, 0.25, 16), index, decay: num(v.fm.decay, fb.fm?.decay ?? 0.1, 0.005, 3) };
    } else if (v.fm === undefined && fb.fm) out.fm = { ...fb.fm };
  }
  if (v.lp !== null) {
    if (isRecord(v.lp)) {
      const track = bool(v.lp.track, fb.lp?.track ?? false);
      const lp: NonNullable<Patch['lp']> = { hz: track ? num(v.lp.hz, fb.lp?.hz ?? 3, 0.5, 24) : num(v.lp.hz, fb.lp?.hz ?? 2400, 80, 18000) };
      if (track) lp.track = true;
      const env = num(v.lp.env, fb.lp?.env ?? 0, 0, 12); if (env > 0) lp.env = env;
      if (v.lp.decay !== undefined || fb.lp?.decay !== undefined) lp.decay = num(v.lp.decay, fb.lp?.decay ?? 0.15, 0.005, 3);
      if (v.lp.q !== undefined || fb.lp?.q !== undefined) lp.q = num(v.lp.q, fb.lp?.q ?? 0.7, 0.2, 12);
      out.lp = lp;
    } else if (v.lp === undefined && fb.lp) out.lp = { ...fb.lp };
  }
  return out;
};

const sanitizeCue = (v: unknown, fb: CueConfig): CueConfig => {
  if (!isRecord(v)) return { ...fb };
  const base = sanitizeObj(v, fb, CUE_SPEC);
  base.space = v.space === undefined ? fb.space : v.space === 'default' ? 'default' : pickOne(v.space, VALID_SPACES, fb.space === 'default' ? 'sfxRoom' : fb.space);
  return base;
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
  if (typeof v.companionInst === 'string' && VALID_INST_IDS.has(v.companionInst)) out.companionInst = v.companionInst as InstrumentId;
  if (Array.isArray(v.fanfare)) {
    const clean = v.fanfare.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).map((x) => int(x, 0, -14, 21)).slice(0, 16);
    if (clean.length > 0) out.fanfare = clean;
  }
  return Object.keys(out).length > 0 ? out : null;
};

export const sanitizeAudioConfig = (raw: unknown, base: AudioConfig = FACTORY_AUDIO_CONFIG): AudioConfig => {
  const out = deepClone(base);
  if (!isRecord(raw)) return out;

  if (isRecord(raw.soundtrack)) {
    out.soundtrack = { ...sanitizeObj(raw.soundtrack, out.soundtrack, SOUNDTRACK_SPEC), songOverrides: deepClone(out.soundtrack.songOverrides) };
    sanitizeMap(raw.soundtrack.songOverrides, out.soundtrack.songOverrides, (ov, fb) =>
      isRecord(ov) ? { gain: num(ov.gain, fb.gain, 0, 2), bpmScale: num(ov.bpmScale, fb.bpmScale, 0.7, 1.35) } : fb, [...SONG_IDS]);
  }
  if (isRecord(raw.volumes)) out.volumes = sanitizeObj(raw.volumes, out.volumes, VOLUMES_SPEC);
  if (isRecord(raw.buses)) {
    out.buses = { ...sanitizeObj(raw.buses, out.buses, BUSES_SPEC), sfxTierGains: { ...out.buses.sfxTierGains } };
    sanitizeMap(raw.buses.sfxTierGains, out.buses.sfxTierGains, (v, fb) => num(v, fb, 0, 2), [...VALID_TIERS]);
  }
  if (isRecord(raw.master)) out.master = sanitizeObj(raw.master, out.master, MASTER_SPEC);
  if (isRecord(raw.musicBalance)) out.musicBalance = sanitizeObj(raw.musicBalance, out.musicBalance, MUSIC_BAL_SPEC);
  if (isRecord(raw.space)) {
    out.space = { ...sanitizeObj(raw.space, out.space, SPACE_SPEC), musicSends: deepClone(out.space.musicSends) };
    sanitizeMap(raw.space.musicSends, out.space.musicSends, (v, fb): [number, number] =>
      Array.isArray(v) && v.length >= 2 ? [num(v[0], fb[0], 0, 1.5), num(v[1], fb[1], 0, 1.5)] : [fb[0], fb[1]], ['dry', 'room', 'hall', 'echo']);
  }
  if (isRecord(raw.ducking)) out.ducking = sanitizeObj(raw.ducking, out.ducking, DUCKING_SPEC);
  if (isRecord(raw.musicLayers)) {
    const ml = raw.musicLayers;
    sanitizeMap(ml.layers, out.musicLayers.layers, (v, fb) => sanitizeLayer(v, fb), Object.keys(out.musicLayers.layers) as MusicLayerKey[]);
    out.musicLayers.riffVol = num(ml.riffVol, out.musicLayers.riffVol, 0, 2.5);
    out.musicLayers.riffHeat = num(ml.riffHeat, out.musicLayers.riffHeat, 0, 2);
    sanitizeMap(ml.evolutionGrooves, out.musicLayers.evolutionGrooves, (v, fb) => sanitizeStep16(v, fb, RE_DRUMS), [...VALID_GROOVES]);
    out.musicLayers.loungeDrums = sanitizeStep16(ml.loungeDrums, out.musicLayers.loungeDrums, RE_DRUMS);
  }
  if (isRecord(raw.director)) {
    out.director = {
      ...sanitizeObj(raw.director, out.director, DIRECTOR_SPEC),
      darkLeadArrangements: Array.isArray(raw.director.darkLeadArrangements)
        ? raw.director.darkLeadArrangements.filter((x): x is string => typeof x === 'string') : [...out.director.darkLeadArrangements],
    };
  }
  if (isRecord(raw.statuses)) {
    out.statuses = { ...sanitizeObj(raw.statuses, out.statuses, STATUSES_SPEC), alerts: { ...out.statuses.alerts } };
    sanitizeMap(raw.statuses.alerts, out.statuses.alerts, (v, fb) => sanitizeLayer(v, fb), Object.keys(out.statuses.alerts) as BoardAlertKey[]);
  }
  sanitizeMap(raw.arrangements, out.arrangements, (v, fb) => sanitizeObj(v, fb, ARR_SPEC));
  if (isRecord(raw.melodies)) out.melodies = sanitizeObj(raw.melodies, out.melodies, { introPickup: ['s'], theme: ['s'], themeB: ['s'], themeBattleB: ['s'] });
  sanitizeMap(raw.weapons, out.weapons, (v, fb) => sanitizeObj(v, fb, WEAPON_SPEC));
  if (isRecord(raw.evolutions)) {
    out.evolutions = { ...sanitizeObj(raw.evolutions, out.evolutions, EVO_SPEC), overrides: out.evolutions.overrides };
    if (isRecord(raw.evolutions.overrides)) {
      const clean: Record<string, Partial<EvolutionOverrideConfig>> = {};
      for (const [id, ov] of Object.entries(raw.evolutions.overrides)) { const s = sanitizeEvoOverride(ov); if (s) clean[id] = s; }
      out.evolutions.overrides = clean;
    }
  }
  if (isRecord(raw.payouts)) {
    const p = raw.payouts, tg = Array.isArray(p.tierGains) ? p.tierGains : [], hs = Array.isArray(p.hitSizes) ? p.hitSizes : [];
    out.payouts = {
      ...sanitizeObj(p, out.payouts, PAYOUTS_SPEC),
      tierGains: [0, 1, 2, 3].map((i) => num(tg[i], out.payouts.tierGains[i], 0, 2)) as [number, number, number, number],
      hitSizes: [0, 1, 2].map((i) => int(hs[i], out.payouts.hitSizes[i], 1, 500)) as [number, number, number],
    };
  }
  sanitizeMap(raw.cues, out.cues, sanitizeCue, Object.keys(out.cues) as CueName[]);
  sanitizeMap(raw.legacySfx, out.legacySfx, (v, fb) => sanitizeLayer(v, fb), [...LEGACY_SFX_NAMES]);
  if (isRecord(raw.fighters)) {
    const f = raw.fighters;
    out.fighters.enabled = bool(f.enabled, out.fighters.enabled);
    out.fighters.cooldownMs = int(f.cooldownMs, out.fighters.cooldownMs, 0, 10000);
    if (isRecord(f.voices)) {
      for (const id of Object.keys(out.fighters.voices) as FighterVoiceId[]) {
        const legacyKey = Object.entries(LEGACY_FIGHTER_NAME_MAP).find(([, next]) => next === id)?.[0];
        const fv = f.voices[id] ?? (legacyKey ? f.voices[legacyKey] : undefined), fb = out.fighters.voices[id];
        if (isRecord(fv)) {
          out.fighters.voices[id] = {
            enabled: bool(fv.enabled, fb.enabled), gain: num(fv.gain, fb.gain, 0, 2),
            pan: num(fv.pan, fb.pan, -1, 1), primaryInst: pickInst(fv.primaryInst, fb.primaryInst),
            secondary: typeof fv.secondary === 'string' && (VALID_INST_IDS.has(fv.secondary) || VALID_DRUM_IDS.has(fv.secondary)) ? (fv.secondary as InstrumentId | DrumId) : fb.secondary,
          } satisfies FighterVoiceConfig;
        }
      }
    }
  }
  sanitizeMap(raw.instruments, out.instruments, sanitizePatch, Object.keys(out.instruments) as InstrumentId[]);
  if (isRecord(raw.drums)) {
    sanitizeMap(raw.drums.voices, out.drums.voices, (v, fb) => sanitizeObj(v, fb, DRUM_SPEC), Object.keys(out.drums.voices) as DrumId[]);
    sanitizeMap(raw.drums.oneShots, out.drums.oneShots, (v, fb) => sanitizeLayer(v, fb), ['riser', 'downlifter', 'subDrop']);
  }
  if (isRecord(raw.ambience)) {
    out.ambience.enabled = bool(raw.ambience.enabled, out.ambience.enabled);
    sanitizeMap(raw.ambience.profiles, out.ambience.profiles, (v, fb) => sanitizeObj(v, fb, AMB_PROFILE_SPEC), [...VALID_AMBIENCE_KINDS]);
    sanitizeMap(raw.ambience.biomeMap, out.ambience.biomeMap, (v, fb) => pickOne(v, VALID_AMBIENCE_KINDS, fb), Object.keys(out.ambience.biomeMap) as AmbienceBiome[]);
  }
  return out;
};

// ─── Storage & Reactive Store ───────────────────────────────────────────────

const loadSavedFromStorage = (): AudioConfig => {
  if (!hasMmkv(storage, 'string')) return deepClone(FACTORY_AUDIO_CONFIG);
  try {
    const raw = storage.getString(AUDIO_CONFIG_STORAGE_KEY);
    return raw ? sanitizeAudioConfig(JSON.parse(raw) as unknown, FACTORY_AUDIO_CONFIG) : deepClone(FACTORY_AUDIO_CONFIG);
  } catch { return deepClone(FACTORY_AUDIO_CONFIG); }
};
const writeSavedToStorage = (cfg: AudioConfig): void => {
  if (!hasMmkv(storage, 'string')) return;
  try { storage.set(AUDIO_CONFIG_STORAGE_KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
};

export interface AudioConfigSnapshot {
  draft: AudioConfig; saved: AudioConfig; active: AudioConfig;
  isDirty: boolean; comparingFactory: boolean; modifiedSections: AudioConfigSection[]; version: number;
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

export const getActiveAudioConfig = (): AudioConfig => offlineOverrideConfig ?? (comparingFactory ? FACTORY_AUDIO_CONFIG : draftConfig);
export const withOfflineAudioConfig = async <T>(cfg: AudioConfig, fn: () => Promise<T>): Promise<T> => {
  const prev = offlineOverrideConfig; offlineOverrideConfig = cfg;
  try { return await fn(); } finally { offlineOverrideConfig = prev; }
};
export const withOfflineAudioConfigSync = <T>(cfg: AudioConfig, fn: () => T): T => {
  const prev = offlineOverrideConfig; offlineOverrideConfig = cfg;
  try { return fn(); } finally { offlineOverrideConfig = prev; }
};
export const getDraftAudioConfig = (): AudioConfig => draftConfig;
export const getSavedAudioConfig = (): AudioConfig => savedConfig;
export const isComparingFactory = (): boolean => comparingFactory;
export const isAudioConfigDirty = (): boolean => !deepEqual(draftConfig, savedConfig);
export const getModifiedSections = (cfg: AudioConfig = draftConfig): AudioConfigSection[] =>
  AUDIO_CONFIG_SECTIONS.filter((sec) => !deepEqual(cfg[sec], FACTORY_AUDIO_CONFIG[sec]));
export const getAudioConfigSnapshot = (): AudioConfigSnapshot => ({
  draft: draftConfig, saved: savedConfig, active: getActiveAudioConfig(),
  isDirty: !deepEqual(draftConfig, savedConfig), comparingFactory,
  modifiedSections: getModifiedSections(draftConfig), version: storeVersion,
});

const broadcast = () => {
  storeVersion += 1;
  const active = getActiveAudioConfig();
  engineSyncs.forEach((fn) => { try { fn(active); } catch { /* ignore */ } });
  const snap = getAudioConfigSnapshot();
  listeners.forEach((fn) => { try { fn(snap); } catch { /* ignore */ } });
};
const applyConfig = (next: AudioConfig, save?: boolean): AudioConfig => {
  draftConfig = next; comparingFactory = false;
  if (save) { savedConfig = deepClone(next); writeSavedToStorage(savedConfig); }
  broadcast();
  return draftConfig;
};
const mutateField = (fn: (cfg: AudioConfig) => void, persist?: boolean): void => {
  const next = deepClone(draftConfig);
  fn(next); draftConfig = next;
  if (comparingFactory) comparingFactory = false;
  if (persist) { savedConfig = deepClone(savedConfig); fn(savedConfig); writeSavedToStorage(savedConfig); }
  broadcast();
};

export const registerAudioEngineSync = (fn: EngineSyncFn): (() => void) => { engineSyncs.add(fn); return () => { engineSyncs.delete(fn); }; };
export const subscribeAudioConfig = (listener: StoreListener): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const replaceAudioConfig = (nextCfg: AudioConfig, opts: { save?: boolean } = {}): AudioConfig => applyConfig(sanitizeAudioConfig(nextCfg, FACTORY_AUDIO_CONFIG), opts.save);
export const updateAudioConfig = (mutator: (draft: AudioConfig) => void): AudioConfig => { const next = deepClone(draftConfig); mutator(next); return applyConfig(next, false); };
export const setAudioVolume = (key: keyof VolumesConfig, value: number, opts: { persist?: boolean } = {}): void => {
  if (!Number.isFinite(value)) return;
  const clamped = Math.round(Math.max(0, Math.min(1, value)) * 100) / 100;
  mutateField((c) => { c.volumes[key] = clamped; }, opts.persist);
};
export const setActiveSong = (songId: SongId, opts: { persist?: boolean } = {}): void =>
  mutateField((c) => { c.soundtrack.activeSong = pickOne(songId, SONG_IDS, FACTORY_AUDIO_CONFIG.soundtrack.activeSong); }, opts.persist);
export const setDynamicPitchShift = (enabled: boolean, opts: { persist?: boolean } = {}): void =>
  mutateField((c) => { c.soundtrack.dynamicPitchShift = Boolean(enabled); }, opts.persist);
export const setOverworldLightSnare = (enabled: boolean, opts: { persist?: boolean } = {}): void =>
  mutateField((c) => { c.soundtrack.overworldLightSnare = Boolean(enabled); }, opts.persist);
export const setComparingFactory = (on: boolean): void => { if (comparingFactory !== on) { comparingFactory = on; broadcast(); } };
export const saveAudioConfig = (): void => { savedConfig = deepClone(draftConfig); writeSavedToStorage(savedConfig); broadcast(); };
export const revertAudioConfig = (): void => { applyConfig(deepClone(savedConfig), false); };
export const resetAudioConfig = (opts: { save?: boolean } = {}): void => { applyConfig(deepClone(FACTORY_AUDIO_CONFIG), opts.save); };
export const resetAudioConfigSection = (section: AudioConfigSection): void => {
  const next = deepClone(draftConfig);
  (next as unknown as Record<string, unknown>)[section] = deepClone(FACTORY_AUDIO_CONFIG[section]);
  applyConfig(next, false);
};
export const exportAudioConfigJson = (pretty = true): string => JSON.stringify(draftConfig, null, pretty ? 2 : 0);

export interface ImportAudioConfigResult {
  ok: boolean; error?: string; changedSections?: AudioConfigSection[]; mode?: 'full' | 'partial';
}
export const importAudioConfigJson = (rawText: string, opts: { save?: boolean } = {}): ImportAudioConfigResult => {
  const trimmed = rawText.trim();
  if (!trimmed) return { ok: false, error: 'Paste JSON before importing.' };
  let parsed: unknown;
  try { parsed = JSON.parse(trimmed); } catch (err) {
    return { ok: false, error: `Invalid JSON: ${err instanceof Error ? err.message : 'Invalid JSON syntax'}` };
  }
  if (!isRecord(parsed)) return { ok: false, error: 'JSON root must be an object ({ ... }).' };
  if (parsed.schemaVersion !== undefined && parsed.schemaVersion !== AUDIO_CONFIG_SCHEMA_VERSION) {
    return { ok: false, error: `Unsupported schemaVersion "${String(parsed.schemaVersion)}" (expected ${AUDIO_CONFIG_SCHEMA_VERSION}).` };
  }
  const recognized = AUDIO_CONFIG_SECTIONS.filter((sec) => sec in parsed);
  if (recognized.length === 0) return { ok: false, error: 'No recognized audio config sections found (expected volumes, master, weapons, cues, etc.).' };
  const isFull = parsed.schemaVersion === AUDIO_CONFIG_SCHEMA_VERSION && recognized.length >= 10;
  applyConfig(sanitizeAudioConfig(parsed, isFull ? FACTORY_AUDIO_CONFIG : draftConfig), opts.save);
  return { ok: true, changedSections: getModifiedSections(draftConfig), mode: isFull ? 'full' : 'partial' };
};

export const reloadAudioConfigFromStorage = (): void => { savedConfig = loadSavedFromStorage(); applyConfig(deepClone(savedConfig), false); };
export const resetAudioConfigForTests = (): void => {
  if (hasMmkv(storage, 'string')) safeStorageRemove(storage, AUDIO_CONFIG_STORAGE_KEY);
  savedConfig = deepClone(FACTORY_AUDIO_CONFIG);
  applyConfig(deepClone(FACTORY_AUDIO_CONFIG), false);
};
export const useAudioConfig = (): AudioConfigSnapshot => {
  const [snap, setSnap] = useState<AudioConfigSnapshot>(() => getAudioConfigSnapshot());
  useEffect(() => { setSnap(getAudioConfigSnapshot()); return subscribeAudioConfig(setSnap); }, []);
  return snap;
};

export const AudioConfigStore = {
  getActive: getActiveAudioConfig, getDraft: getDraftAudioConfig, getSaved: getSavedAudioConfig,
  getSnapshot: getAudioConfigSnapshot, isDirty: isAudioConfigDirty, isComparingFactory,
  setComparingFactory, getModifiedSections, update: updateAudioConfig, replace: replaceAudioConfig,
  withOfflineOverride: withOfflineAudioConfig, setVolume: setAudioVolume, setActiveSong,
  setDynamicPitchShift, setOverworldLightSnare, save: saveAudioConfig, revert: revertAudioConfig,
  reset: resetAudioConfig, resetSection: resetAudioConfigSection, exportJson: exportAudioConfigJson,
  importJson: importAudioConfigJson, reload: reloadAudioConfigFromStorage, subscribe: subscribeAudioConfig,
};
