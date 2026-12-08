/**
 * Short, distinct procedural vocal timbre signatures for all 15 animal fighters.
 *
 * Sakurai Ep. #107 ("Voice Recording"):
 *   - Short (60-130 ms), infrequent (1.8 s per-fighter cooldown) character calls
 *     with unmistakable timbre differentiation convey life without causing battle fatigue.
 *   - Strictly Tier B, sfxRoom space, scale-locked and pitch-folded <= 2,400 Hz so
 *     fighter calls never mask Tier S/A impacts or pierce phone speakers.
 */
import { normalizeFighterName } from '@/utils/fighterMigration';
import { chip, foldFreq } from './chip';
import { getActiveAudioConfig } from './config';
import { DRUM_IDS, drum, note, type DrumId, type InstrumentId } from './instruments';
import { songChordVoicing } from './songPacks';
import { degreeToFreq, degreeToSemis, type ModeName } from './theory';
import type { FighterCallKind, FighterVoiceId, SongPack } from './types';

export type { FighterCallKind, FighterVoiceId };

export const FIGHTER_VOICE_IDS: readonly FighterVoiceId[] = [
  'Orange Tabby',
  'Sly Fox',
  'Panda',
  'Emperor Penguin',
  'Corgi',
  'Axolotl',
  'Cairn Turtle',
  'Ember Tiger',
  'Plump Pig',
  'Bandit Raccoon',
  'Crafty Platypus',
  'Chill Capybara',
  'Sleepy Sloth',
  'March Hare',
  'Monkey',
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
  'Ember Tiger': {
    id: 'Ember Tiger',
    label: 'Ember Tiger',
    summary: 'Warm tiger growl-puff & ember crackle (brass + crackle)',
    primaryInst: 'brass',
    secondary: 'crackle',
    pan: 0.22,
  },
  'Plump Pig': {
    id: 'Plump Pig',
    label: 'Plump Pig',
    summary: 'Bouncy rosy snort-chime (kalimba + glock)',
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
  'Crafty Platypus': {
    id: 'Crafty Platypus',
    label: 'Crafty Platypus',
    summary: 'Quirky bill-chatter & river shimmer (theremin + harp)',
    primaryInst: 'theremin',
    secondary: 'harp',
    pan: -0.21,
  },
  'Chill Capybara': {
    id: 'Chill Capybara',
    label: 'Chill Capybara',
    summary: 'Serene electric hum & zen chime (saw + bell)',
    primaryInst: 'saw',
    secondary: 'bell',
    pan: 0.21,
  },
  'Sleepy Sloth': {
    id: 'Sleepy Sloth',
    label: 'Sleepy Sloth',
    summary: 'Soft drowsy sigh & sudden claw snap (pluck + rim)',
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
  Monkey: {
    id: 'Monkey',
    label: 'Monkey',
    summary: 'Cheeky canopy bounce & rhythmic bongo pop (steel + tom)',
    primaryInst: 'steel',
    secondary: 'tom',
    pan: -0.22,
  },
};

export interface FighterCallCtx {
  t: number;
  g: number;
  mode: ModeName;
  key: number;
  root: number;
  /** Active Synthwave SongPack (null/undefined on frozen Classic NShapes). */
  pack?: SongPack | null;
  /** Live bar index for pulling exact active chord voicing on Synthwave tracks. */
  barAt?: number;
}

export const isFighterVoiceId = (fighter: string): fighter is FighterVoiceId =>
  normalizeFighterName(fighter) in FIGHTER_VOICE_META;

const semi = (freq: number, semis: number) => foldFreq(freq * Math.pow(2, semis / 12), 2400);

const isDrumId = (id: string): id is DrumId => (DRUM_IDS as readonly string[]).includes(id);

const isFighterDegConsonant = (pack: SongPack, barAt: number, root: number, absDeg: number): boolean => {
  if (pack.meta.id === 'cloudline-drift' && ((absDeg % 7) + 7) % 7 === 5) return false;
  const mode = pack.meta.mode;
  const voicing = songChordVoicing(pack, barAt);
  const pc = ((degreeToSemis(mode, absDeg) % 12) + 12) % 12;
  let clash = false;
  for (let i = 0; i < voicing.length; i++) {
    const cp = ((degreeToSemis(mode, root + voicing[i]) % 12) + 12) % 12;
    if (pc === cp) return true;
    const dist = (pc - cp + 12) % 12;
    if (dist === 1 || dist === 11) clash = true;
  }
  return !clash;
};

const snapFighterDeg = (pack: SongPack, barAt: number, root: number, absDeg: number): number => {
  if (isFighterDegConsonant(pack, barAt, root, absDeg)) return absDeg;
  for (const delta of [1, -1, 2, -2, 3, -3]) {
    if (isFighterDegConsonant(pack, barAt, root, absDeg + delta)) return absDeg + delta;
  }
  const v0 = songChordVoicing(pack, barAt)[0] ?? 0;
  return root + v0 + Math.floor((absDeg - root) / 7) * 7;
};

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

  const pack = c.pack ?? null;
  const barAt = c.barAt ?? 0;
  const foldCap = Math.min(2400, getActiveAudioConfig().buses.foldFreqHz);
  const resolveDeg = (deg: number): number => {
    if (!pack) return c.root + deg;
    const v = songChordVoicing(pack, barAt);
    const oct = Math.floor(deg / 7);
    const rem = ((deg % 7) + 7) % 7;
    let mapped: number;
    if (rem === 0) mapped = c.root + (v[0] ?? 0) + oct * 7;
    else if (rem === 2) mapped = c.root + (v[1] ?? 2) + oct * 7;
    else if (rem === 4) mapped = c.root + (v[2] ?? 4) + oct * 7;
    else if (rem === 6) mapped = c.root + (v[3] ?? 6) + oct * 7;
    else mapped = c.root + deg;
    return snapFighterDeg(pack, barAt, c.root, mapped);
  };
  const f = (deg: number, oct: number) => foldFreq(degreeToFreq(c.mode, c.key, resolveDeg(deg), oct), foldCap);
  const g = voiceCfg.gain;
  const pInst = voiceCfg.primaryInst;
  const sVoice = voiceCfg.secondary;
  const synthOpt = pack ? { lpHz: pack.sfxPalette.cueLpHz, detuneCents: pack.tuningCents } : {};
  const opt = { bus: 'sfx' as const, tier: 'B' as const, space: 'sfxRoom' as const, pan: voiceCfg.pan, ...synthOpt };
  const isHurt = kind === 'hurt';
  const isCheer = kind === 'cheer';

  switch (voiceId) {
    case 'Orange Tabby': {
      const startDeg = isCheer ? 4 : 2;
      const base = f(startDeg, 5);
      const peak = pack
        ? f(isHurt ? 0 : isCheer ? 7 : 4, 5)
        : isHurt ? semi(base, -3) : semi(base, 4);
      const endF = pack
        ? (isHurt ? f(-3, 5) : base)
        : isHurt ? semi(base, -5) : base;
      note(pInst, base, c.t, 0.06, { ...opt, vol: 0.72 * g, slideTo: peak });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.052, 0.56 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, peak, c.t + 0.052, 0.068, { ...opt, vol: 0.56 * g, slideTo: endF });
      return true;
    }
    case 'Sly Fox': {
      const step = Math.min(0.055, Math.max(0.038, c.g * 0.85));
      const d1 = isHurt ? 4 : isCheer ? 4 : 2;
      const d2 = isHurt ? (pack ? 0 : 1) : isCheer ? 9 : 7;
      note(pInst, f(d1, 5), c.t, 0.105, { ...opt, vol: 1.68 * g });
      note(pInst, f(d1, 4), c.t, 0.095, { ...opt, vol: 0.95 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + step, 1.05 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(d2, 5), c.t + step, 0.135, { ...opt, vol: 1.62 * g });
      return true;
    }
    case 'Panda': {
      const rootF = f(0, 2);
      const barkTo = isHurt ? (pack ? f(-3, 2) : semi(rootF, -2)) : f(isCheer ? 4 : 2, 3);
      note(pInst, rootF, c.t, 0.09, { ...opt, vol: 0.74 * g, slideTo: barkTo });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.012, 0.66 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : 4, 2), c.t + 0.012, 0.085, { ...opt, vol: 0.66 * g });
      return true;
    }
    case 'Emperor Penguin': {
      const f1 = f(4, 5);
      const f2 = f(isHurt ? 2 : isCheer ? 9 : 7, 5);
      note(pInst, f1, c.t, 0.058, { ...opt, vol: 0.9 * g });
      note(pInst, f2, c.t + 0.048, 0.078, { ...opt, vol: 0.92 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.02, 0.62 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f2, c.t + 0.02, 0.098, { ...opt, vol: 0.62 * g });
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
      const lo = f(isHurt ? (pack ? -3 : -2) : 0, 4);
      note(pInst, hi, c.t + 0.015, 0.11, { ...opt, vol: 0.74 * g, slideTo: lo });
      return true;
    }
    case 'Cairn Turtle': {
      const stoneRoot = f(0, 2);
      const stoneTo = isHurt ? (pack ? f(-3, 2) : semi(stoneRoot, -2)) : f(isCheer ? 4 : 2, 2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.32 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? (pack ? -3 : -2) : 0, 2), c.t, 0.075, { ...opt, vol: 0.34 * g });
      note(pInst, stoneRoot, c.t + 0.008, 0.105, { ...opt, vol: 0.4 * g, slideTo: stoneTo });
      return true;
    }
    case 'Ember Tiger': {
      const puffStart = f(isHurt ? 2 : 0, 3);
      const puffEnd = isHurt ? (pack ? f(-3, 3) : semi(puffStart, -3)) : f(isCheer ? 7 : 4, 3);
      note(pInst, puffStart, c.t, 0.098, { ...opt, vol: 0.96 * g, slideTo: puffEnd });
      if (isDrumId(sVoice)) {
        if (sVoice === 'crackle' && pack && pack.sfxPalette.matchLpHz <= 3000) {
          const cap = Math.round(pack.sfxPalette.matchLpHz * 1.2);
          for (let i = 0; i < 3; i++) {
            chip.noise({
              at: c.t + 0.02 + i * 0.024,
              dur: 0.02,
              vol: 0.36 * g,
              short: true,
              filter: Math.min(cap, 1800 + i * 650),
              bus: 'sfx',
              tier: 'B',
              space: 'dry',
              pan: voiceCfg.pan,
            });
          }
        } else {
          drum(sVoice, c.t + 0.02, 0.64 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
        }
      } else {
        note(sVoice, f(isHurt ? (pack ? 0 : 1) : isCheer ? 9 : 7, 4), c.t + 0.02, 0.075, { ...opt, vol: 0.72 * g });
      }
      return true;
    }
    case 'Plump Pig': {
      const r1 = f(isHurt ? 4 : 0, 4);
      const r2 = f(isHurt ? (pack ? 2 : 1) : isCheer ? 7 : 4, 4);
      const sparkle = f(isHurt ? 0 : isCheer ? 9 : 7, 4);
      note(pInst, r1, c.t, 0.052, { ...opt, vol: 0.92 * g });
      note(pInst, r2, c.t + 0.042, 0.068, { ...opt, vol: 0.96 * g });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.048, 0.58 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, sparkle, c.t + 0.052, 0.076, { ...opt, vol: 0.74 * g });
      return true;
    }
    case 'Bandit Raccoon': {
      const sneak = f(isHurt ? 4 : 2, 4);
      const chitter = f(isHurt ? 2 : isCheer ? 7 : 4, 4);
      const bendTo = pack
        ? f(isHurt ? 0 : isCheer ? 9 : 7, 4)
        : isHurt ? semi(chitter, -3) : semi(chitter, isCheer ? 5 : 2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.6 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, sneak, c.t, 0.042, { ...opt, vol: 0.74 * g });
      note(pInst, chitter, c.t + 0.04, 0.078, { ...opt, vol: 0.74 * g, slideTo: bendTo });
      return true;
    }
    case 'Crafty Platypus': {
      const inkStart = f(isHurt ? 4 : 2, 4);
      const inkEnd = pack
        ? f(isHurt ? 0 : isCheer ? 9 : 4, 4)
        : isHurt ? semi(inkStart, -4) : semi(inkStart, isCheer ? 7 : 4);
      note(pInst, inkStart, c.t, 0.105, { ...opt, vol: 0.7 * g, slideTo: inkEnd });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.03, 0.5 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.028, 0.082, { ...opt, vol: 0.62 * g });
      return true;
    }
    case 'Chill Capybara': {
      const arcStart = f(isHurt ? 4 : 2, 4);
      const arcEnd = pack
        ? f(isHurt ? 0 : isCheer ? 7 : 4, 4)
        : isHurt ? semi(arcStart, -5) : semi(arcStart, isCheer ? 7 : 4);
      note(pInst, arcStart, c.t, 0.085, { ...opt, vol: 0.96 * g, slideTo: arcEnd });
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.032, 0.66 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 9 : 7, 4), c.t + 0.034, 0.105, { ...opt, vol: 0.9 * g });
      return true;
    }
    case 'Sleepy Sloth': {
      const fangStart = f(isCheer ? 7 : 4, 4);
      const fangEnd = pack
        ? f(isHurt ? 0 : isCheer ? 9 : 2, 4)
        : isHurt ? semi(fangStart, -4) : isCheer ? semi(fangStart, 3) : semi(fangStart, -2);
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.78 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 2 : 7, 4), c.t, 0.038, { ...opt, vol: 0.8 * g });
      note(pInst, fangStart, c.t + 0.018, 0.085, { ...opt, vol: 1.08 * g, slideTo: fangEnd });
      return true;
    }
    case 'March Hare': {
      if (isDrumId(sVoice)) drum(sVoice, c.t, 0.72 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
      else note(sVoice, f(0, 5), c.t, 0.042, { ...opt, vol: 0.76 * g });
      note(pInst, f(isHurt ? 2 : 0, 5), c.t + 0.008, 0.056, { ...opt, vol: 1.05 * g });
      note(pInst, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.056, 0.078, { ...opt, vol: 1.1 * g });
      return true;
    }
    case 'Monkey': {
      if (isHurt) {
        if (isDrumId(sVoice)) drum(sVoice, c.t, 0.58 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
        else note(sVoice, f(2, 4), c.t, 0.048, { ...opt, vol: 0.58 * g });
        note(pInst, f(4, 4), c.t + 0.008, 0.052, { ...opt, vol: 0.72 * g });
        note(pInst, f(0, 4), c.t + 0.054, 0.068, { ...opt, vol: 0.66 * g });
      } else if (isCheer) {
        if (isDrumId(sVoice)) {
          drum(sVoice, c.t, 0.66 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
          drum(sVoice, c.t + 0.044, 0.54 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
        } else {
          note(sVoice, f(0, 4), c.t, 0.048, { ...opt, vol: 0.64 * g });
        }
        note(pInst, f(0, 5), c.t, 0.048, { ...opt, vol: 0.84 * g });
        note(pInst, f(4, 5), c.t + 0.042, 0.052, { ...opt, vol: 0.88 * g });
        note(pInst, f(7, 5), c.t + 0.082, 0.076, { ...opt, vol: 0.96 * g });
      } else {
        note(pInst, f(0, 5), c.t, 0.056, { ...opt, vol: 0.86 * g });
        if (isDrumId(sVoice)) drum(sVoice, c.t + 0.022, 0.68 * g, 'sfx', voiceCfg.pan, false, 'B', 'dry');
        else note(sVoice, f(2, 4), c.t + 0.022, 0.05, { ...opt, vol: 0.66 * g });
        note(pInst, f(4, 5), c.t + 0.048, 0.072, { ...opt, vol: 0.92 * g });
      }
      return true;
    }
  }
};
