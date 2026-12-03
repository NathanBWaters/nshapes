/**
 * Short, distinct procedural vocal timbre signatures for all 14 animal fighters ([AU-07]).
 *
 * Sakurai Ep. #107 ("Voice Recording"):
 *   - Short (60-130 ms), infrequent (1.8 s per-fighter cooldown) character calls
 *     with unmistakable timbre differentiation convey life without causing battle fatigue.
 *   - Strictly Tier B, sfxRoom space, scale-locked and pitch-folded <= 2,400 Hz so
 *     fighter calls never mask Tier S/A impacts or pierce phone speakers.
 */
import { normalizeFighterName } from '@/utils/fighterMigration';
import { foldFreq } from './chip';
import { getActiveAudioConfig } from './config';
import { DRUM_IDS, drum, note, type DrumId, type InstrumentId } from './instruments';
import { degreeToFreq, type ModeName } from './theory';

export type FighterVoiceId =
  | 'Orange Tabby'
  | 'Sly Fox'
  | 'Panda'
  | 'Emperor Penguin'
  | 'Corgi'
  | 'Axolotl'
  | 'Cairn Turtle'
  | 'Cinder Drake'
  | 'Prism Frog'
  | 'Bandit Raccoon'
  | 'Mimic Octopus'
  | 'Storm Jellyfish'
  | 'Snap Viper'
  | 'March Hare';

export type FighterCallKind = 'cheer' | 'hurt' | 'signature';

export const FIGHTER_VOICE_IDS: readonly FighterVoiceId[] = [
  'Orange Tabby',
  'Sly Fox',
  'Panda',
  'Emperor Penguin',
  'Corgi',
  'Axolotl',
  'Cairn Turtle',
  'Cinder Drake',
  'Prism Frog',
  'Bandit Raccoon',
  'Mimic Octopus',
  'Storm Jellyfish',
  'Snap Viper',
  'March Hare',
];

/** Minimum gap between two vocal calls from the same fighter (ms) so fast chains never spam. */
export const FIGHTER_CALL_COOLDOWN_MS = 1800;

export interface FighterVoiceMeta {
  id: FighterVoiceId;
  label: string;
  summary: string;
  primaryInst: InstrumentId;
  secondary: InstrumentId | DrumId;
  pan: number;
}

export const FIGHTER_VOICE_META: Record<FighterVoiceId, FighterVoiceMeta> = {
  'Orange Tabby': {
    id: 'Orange Tabby',
    label: 'Orange Tabby',
    summary: 'Cheeky rising-falling cat-chirp glide (flute + whistle)',
    primaryInst: 'flute',
    secondary: 'whistle',
    pan: -0.22,
  },
  'Sly Fox': {
    id: 'Sly Fox',
    label: 'Sly Fox',
    summary: 'Sharp staccato double-yip (clav + banjo)',
    primaryInst: 'clav',
    secondary: 'banjo',
    pan: 0.24,
  },
  Panda: {
    id: 'Panda',
    label: 'Panda',
    summary: 'Warm low plush grumble (horn + brassStab)',
    primaryInst: 'horn',
    secondary: 'brassStab',
    pan: -0.18,
  },
  'Emperor Penguin': {
    id: 'Emperor Penguin',
    label: 'Emperor Penguin',
    summary: 'Crystalline icy trill (celesta + glass <= 2.4 kHz)',
    primaryInst: 'celesta',
    secondary: 'glass',
    pan: 0.2,
  },
  Corgi: {
    id: 'Corgi',
    label: 'Corgi',
    summary: 'Bouncy playful arf-pop (marimba + woodblock)',
    primaryInst: 'marimba',
    secondary: 'woodblock',
    pan: -0.25,
  },
  Axolotl: {
    id: 'Axolotl',
    label: 'Axolotl',
    summary: 'Bubbly pond-pop + dreamy chime glide (woodblockLo + vibes)',
    primaryInst: 'vibes',
    secondary: 'woodblockLo',
    pan: 0.22,
  },
  'Cairn Turtle': {
    id: 'Cairn Turtle',
    label: 'Cairn Turtle',
    summary: 'Deep resonant stone-knock hum (sub + taiko)',
    primaryInst: 'sub',
    secondary: 'taiko',
    pan: -0.2,
  },
  'Cinder Drake': {
    id: 'Cinder Drake',
    label: 'Cinder Drake',
    summary: 'Fiery baby-dragon puff & ember crackle (brass + crackle)',
    primaryInst: 'brass',
    secondary: 'crackle',
    pan: 0.22,
  },
  'Prism Frog': {
    id: 'Prism Frog',
    label: 'Prism Frog',
    summary: 'Crisp ascending chromatic ribbit-chime (kalimba + glock)',
    primaryInst: 'kalimba',
    secondary: 'glock',
    pan: -0.24,
  },
  'Bandit Raccoon': {
    id: 'Bandit Raccoon',
    label: 'Bandit Raccoon',
    summary: 'Sneaky mischievous caper-chitter (accordion + pizz)',
    primaryInst: 'accordion',
    secondary: 'pizz',
    pan: 0.25,
  },
  'Mimic Octopus': {
    id: 'Mimic Octopus',
    label: 'Mimic Octopus',
    summary: 'Slinky aquatic ink-glide & shell shimmer (theremin + harp)',
    primaryInst: 'theremin',
    secondary: 'harp',
    pan: -0.21,
  },
  'Storm Jellyfish': {
    id: 'Storm Jellyfish',
    label: 'Storm Jellyfish',
    summary: 'Crackling voltaic arc & resonant chime (saw + bell)',
    primaryInst: 'saw',
    secondary: 'bell',
    pan: 0.21,
  },
  'Snap Viper': {
    id: 'Snap Viper',
    label: 'Snap Viper',
    summary: 'Taut coiled fang-snap & strike (pluck + rim)',
    primaryInst: 'pluck',
    secondary: 'rim',
    pan: -0.23,
  },
  'March Hare': {
    id: 'March Hare',
    label: 'March Hare',
    summary: 'Crisp pocket-watch double-hop chime (toy + tick)',
    primaryInst: 'toy',
    secondary: 'tick',
    pan: 0.23,
  },
};

export interface FighterCallCtx {
  t: number;
  g: number;
  mode: ModeName;
  key: number;
  root: number;
}

export const isFighterVoiceId = (fighter: string): fighter is FighterVoiceId =>
  normalizeFighterName(fighter) in FIGHTER_VOICE_META;

const semi = (freq: number, semis: number) => foldFreq(freq * Math.pow(2, semis / 12), 2400);

const isDrumId = (id: string): id is DrumId => (DRUM_IDS as readonly string[]).includes(id);

/** Synthesize one 60-130 ms Tier B scale-locked fighter call on the chip. */
export const playFighterVoice = (
  fighter: string,
  kind: FighterCallKind,
  c: FighterCallCtx
): boolean => {
  const canonical = normalizeFighterName(fighter);
  if (!(canonical in FIGHTER_VOICE_META)) return false;
  const voiceId = canonical as FighterVoiceId;
  const fcfg = getActiveAudioConfig().fighters;
  if (!fcfg.enabled) return false;
  const voiceCfg = fcfg.voices[voiceId];
  if (!voiceCfg || !voiceCfg.enabled || voiceCfg.gain <= 0) return false;

  const foldCap = Math.min(2400, getActiveAudioConfig().buses.foldFreqHz);
  const f = (deg: number, oct: number) => foldFreq(degreeToFreq(c.mode, c.key, c.root + deg, oct), foldCap);
  const g = voiceCfg.gain;
  const pInst = voiceCfg.primaryInst;
  const sVoice = voiceCfg.secondary;
  const opt = { bus: 'sfx' as const, tier: 'B' as const, space: 'sfxRoom' as const, pan: voiceCfg.pan };
  const isHurt = kind === 'hurt';
  const isCheer = kind === 'cheer';

  switch (voiceId) {
    case 'Orange Tabby': {
      const base = f(isCheer ? 4 : 2, 5);
      const peak = isHurt ? semi(base, -3) : semi(base, 4);
      note(pInst, base, c.t, 0.06, { ...opt, vol: 0.72 * g, slideTo: peak });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.052, 0.56 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, peak, c.t + 0.052, 0.068, { ...opt, vol: 0.56 * g, slideTo: isHurt ? semi(base, -5) : base });
      return true;
    }
    case 'Sly Fox': {
      const step = Math.min(0.055, Math.max(0.038, c.g * 0.85));
      const d1 = isHurt ? 4 : isCheer ? 4 : 2;
      const d2 = isHurt ? 1 : isCheer ? 9 : 7;
      note(pInst, f(d1, 5), c.t, 0.045, { ...opt, vol: 0.82 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + step, 0.78 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(d2, 5), c.t + step, 0.065, { ...opt, vol: 0.78 * g });
      return true;
    }
    case 'Panda': {
      const rootF = f(0, 2);
      const barkTo = isHurt ? semi(rootF, -2) : f(isCheer ? 4 : 2, 3);
      note(pInst, rootF, c.t, 0.09, { ...opt, vol: 0.8 * g, slideTo: barkTo });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.012, 0.72 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : 4, 2), c.t + 0.012, 0.085, { ...opt, vol: 0.72 * g });
      return true;
    }
    case 'Emperor Penguin': {
      const f1 = f(isHurt ? 4 : 4, 5);
      const f2 = f(isHurt ? 2 : isCheer ? 9 : 7, 5);
      note(pInst, f1, c.t, 0.055, { ...opt, vol: 0.75 * g });
      note(pInst, f2, c.t + 0.048, 0.072, { ...opt, vol: 0.78 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.02, 0.52 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f2, c.t + 0.02, 0.095, { ...opt, vol: 0.52 * g });
      return true;
    }
    case 'Corgi': {
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.52 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 2 : 0, 6), c.t, 0.04, { ...opt, vol: 0.52 * g });
      note(pInst, f(isHurt ? 2 : 0, 5), c.t, 0.05, { ...opt, vol: 0.8 * g });
      note(pInst, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.055, 0.068, { ...opt, vol: 0.82 * g });
      return true;
    }
    case 'Axolotl': {
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.65 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : 2, 4), c.t, 0.045, { ...opt, vol: 0.65 * g });
      const hi = f(isCheer ? 7 : 4, 4);
      const lo = f(isHurt ? -2 : 0, 4);
      note(pInst, hi, c.t + 0.015, 0.11, { ...opt, vol: 0.74 * g, slideTo: lo });
      return true;
    }
    case 'Cairn Turtle': {
      const stoneRoot = f(0, 2);
      const stoneTo = isHurt ? semi(stoneRoot, -2) : f(isCheer ? 4 : 2, 2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.58 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? -2 : 0, 2), c.t, 0.075, { ...opt, vol: 0.58 * g });
      note(pInst, stoneRoot, c.t + 0.008, 0.105, { ...opt, vol: 0.84 * g, slideTo: stoneTo });
      return true;
    }
    case 'Cinder Drake': {
      const puffStart = f(isHurt ? 2 : 0, 3);
      const puffEnd = isHurt ? semi(puffStart, -3) : f(isCheer ? 7 : 4, 3);
      note(pInst, puffStart, c.t, 0.088, { ...opt, vol: 0.76 * g, slideTo: puffEnd });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.02, 0.64 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 1 : isCheer ? 9 : 7, 4), c.t + 0.02, 0.07, { ...opt, vol: 0.58 * g });
      return true;
    }
    case 'Prism Frog': {
      const r1 = f(isHurt ? 4 : 0, 4);
      const r2 = f(isHurt ? 1 : isCheer ? 7 : 4, 4);
      const sparkle = f(isHurt ? 0 : isCheer ? 9 : 7, 4);
      note(pInst, r1, c.t, 0.048, { ...opt, vol: 0.78 * g });
      note(pInst, r2, c.t + 0.042, 0.064, { ...opt, vol: 0.82 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.048, 0.52 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, sparkle, c.t + 0.052, 0.072, { ...opt, vol: 0.62 * g });
      return true;
    }
    case 'Bandit Raccoon': {
      const sneak = f(isHurt ? 4 : 2, 4);
      const chitter = f(isHurt ? 2 : isCheer ? 7 : 4, 4);
      const bendTo = isHurt ? semi(chitter, -3) : semi(chitter, isCheer ? 5 : 2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.6 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, sneak, c.t, 0.042, { ...opt, vol: 0.74 * g });
      note(pInst, chitter, c.t + 0.04, 0.078, { ...opt, vol: 0.74 * g, slideTo: bendTo });
      return true;
    }
    case 'Mimic Octopus': {
      const inkStart = f(isHurt ? 4 : 2, 4);
      const inkEnd = isHurt ? semi(inkStart, -4) : semi(inkStart, isCheer ? 7 : 4);
      note(pInst, inkStart, c.t, 0.105, { ...opt, vol: 0.7 * g, slideTo: inkEnd });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.03, 0.5 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.028, 0.082, { ...opt, vol: 0.62 * g });
      return true;
    }
    case 'Storm Jellyfish': {
      const arcStart = f(isHurt ? 4 : 2, 4);
      const arcEnd = isHurt ? semi(arcStart, -5) : semi(arcStart, isCheer ? 7 : 4);
      note(pInst, arcStart, c.t, 0.07, { ...opt, vol: 0.68 * g, slideTo: arcEnd });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.032, 0.56 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 9 : 7, 4), c.t + 0.034, 0.088, { ...opt, vol: 0.66 * g });
      return true;
    }
    case 'Snap Viper': {
      const fangStart = f(isCheer ? 7 : 4, 4);
      const fangEnd = isHurt ? semi(fangStart, -4) : isCheer ? semi(fangStart, 3) : semi(fangStart, -2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.68 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 2 : 7, 4), c.t, 0.032, { ...opt, vol: 0.66 * g });
      note(pInst, fangStart, c.t + 0.018, 0.072, { ...opt, vol: 0.82 * g, slideTo: fangEnd });
      return true;
    }
    case 'March Hare': {
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.62 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(0, 5), c.t, 0.035, { ...opt, vol: 0.58 * g });
      note(pInst, f(isHurt ? 2 : 0, 5), c.t + 0.008, 0.044, { ...opt, vol: 0.78 * g });
      note(pInst, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.056, 0.064, { ...opt, vol: 0.82 * g });
      return true;
    }
  }
};
