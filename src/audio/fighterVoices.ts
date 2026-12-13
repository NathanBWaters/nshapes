/**
 * Short (60-130 ms) procedural vocal timbre signatures for all 15 animal fighters.
 * Strictly Tier B, sfxRoom space, scale-locked and pitch-folded <= 2,400 Hz.
 */
import { normalizeFighterName } from '@/utils/fighterMigration';
import { chip, foldFreq } from './chip';
import { FACTORY_AUDIO_CONFIG, getActiveAudioConfig } from './config';
import { DRUM_IDS, drum, note, type DrumId, type InstrumentId } from './instruments';
import { resolveSongChordDegree } from './songPacks';
import { degreeToFreq, type ModeName } from './theory';
import type { FighterCallKind, FighterVoiceId, SongPack } from './types';

export type { FighterCallKind, FighterVoiceId };

export const FIGHTER_CALL_COOLDOWN_MS = 1800;

export interface FighterVoiceMeta {
  id: FighterVoiceId;
  label: string;
  summary: string;
  primaryInst: InstrumentId;
  secondary: InstrumentId | DrumId;
  pan: number;
}

const FIGHTER_SUMMARIES: Record<FighterVoiceId, string> = {
  'Orange Tabby': 'Cheeky rising-falling cat-chirp glide (flute + whistle)',
  'Sly Fox': 'Sharp staccato double-yip (clav + banjo)',
  Panda: 'Warm low plush grumble (horn + brassStab)',
  'Emperor Penguin': 'Crystalline icy trill (celesta + glass <= 2.4 kHz)',
  Corgi: 'Bouncy playful arf-pop (marimba + woodblock)',
  Axolotl: 'Bubbly pond-pop + dreamy chime glide (woodblockLo + vibes)',
  'Cairn Turtle': 'Deep resonant stone-knock hum (sub + taiko)',
  'Ember Tiger': 'Warm tiger growl-puff & ember crackle (brass + crackle)',
  'Plump Pig': 'Bouncy rosy snort-chime (kalimba + glock)',
  'Bandit Raccoon': 'Sneaky mischievous caper-chitter (accordion + pizz)',
  'Crafty Platypus': 'Quirky bill-chatter & river shimmer (theremin + harp)',
  'Chill Capybara': 'Serene electric hum & zen chime (saw + bell)',
  'Sleepy Sloth': 'Soft drowsy sigh & sudden claw snap (pluck + rim)',
  'March Hare': 'Crisp pocket-watch double-hop chime (toy + tick)',
  Monkey: 'Cheeky canopy bounce & rhythmic bongo pop (steel + tom)',
};

export const FIGHTER_VOICE_IDS: readonly FighterVoiceId[] = Object.keys(FIGHTER_SUMMARIES) as FighterVoiceId[];

export const FIGHTER_VOICE_META: Record<FighterVoiceId, FighterVoiceMeta> = Object.fromEntries(
  FIGHTER_VOICE_IDS.map((id) => {
    const v = FACTORY_AUDIO_CONFIG.fighters.voices[id];
    return [id, { id, label: id, summary: FIGHTER_SUMMARIES[id], primaryInst: v.primaryInst, secondary: v.secondary, pan: v.pan }];
  })
) as Record<FighterVoiceId, FighterVoiceMeta>;

export interface FighterCallCtx {
  t: number; g: number; mode: ModeName; key: number; root: number;
  pack?: SongPack | null; barAt?: number;
}

export const isFighterVoiceId = (fighter: string): fighter is FighterVoiceId =>
  normalizeFighterName(fighter) in FIGHTER_VOICE_META;

const semi = (freq: number, semis: number) => foldFreq(freq * Math.pow(2, semis / 12), 2400);
const isDrumId = (id: string): id is DrumId => (DRUM_IDS as readonly string[]).includes(id);

/** Synthesize one 60-130 ms Tier B scale-locked fighter call on the chip. */
export const playFighterVoice = (fighter: string, kind: FighterCallKind, c: FighterCallCtx): boolean => {
  const canonical = normalizeFighterName(fighter);
  if (!(canonical in FIGHTER_VOICE_META)) return false;
  const voiceId = canonical as FighterVoiceId;
  const fcfg = getActiveAudioConfig().fighters;
  if (!fcfg.enabled) return false;
  const vc = fcfg.voices[voiceId];
  if (!vc || !vc.enabled || vc.gain <= 0) return false;

  const pack = c.pack ?? null;
  const barAt = c.barAt ?? 0;
  const foldCap = Math.min(2400, getActiveAudioConfig().buses.foldFreqHz);
  const f = (deg: number, oct: number) =>
    foldFreq(degreeToFreq(c.mode, c.key, pack ? resolveSongChordDegree(pack, barAt, c.root, deg) : c.root + deg, oct), foldCap);
  const g = vc.gain;
  const pInst = vc.primaryInst;
  const sVoice = vc.secondary;
  const synthOpt = pack ? { lpHz: pack.sfxPalette.cueLpHz, detuneCents: pack.tuningCents } : {};
  const opt = { bus: 'sfx' as const, tier: 'B' as const, space: 'sfxRoom' as const, pan: vc.pan, ...synthOpt };
  const isHurt = kind === 'hurt';
  const isCheer = kind === 'cheer';

  const P = (freq: number, dt: number, dur: number, vol: number, slideTo?: number) =>
    note(pInst, freq, c.t + dt, dur, { ...opt, vol: vol * g, ...(slideTo !== undefined ? { slideTo } : {}) });
  const S = (dt: number, drumVol: number, freq: number, dur: number, noteVol = drumVol, slideTo?: number) => {
    if (isDrumId(sVoice)) drum(sVoice, c.t + dt, drumVol * g, 'sfx', vc.pan, false, 'B', 'dry');
    else note(sVoice, freq, c.t + dt, dur, { ...opt, vol: noteVol * g, ...(slideTo !== undefined ? { slideTo } : {}) });
  };

  switch (voiceId) {
    case 'Orange Tabby': {
      const base = f(isCheer ? 4 : 2, 5);
      const peak = pack ? f(isHurt ? 0 : isCheer ? 7 : 4, 5) : semi(base, isHurt ? -3 : 4);
      const endF = pack ? (isHurt ? f(-3, 5) : base) : (isHurt ? semi(base, -5) : base);
      P(base, 0, 0.06, 0.72, peak);
      S(0.052, 0.56, peak, 0.068, 0.56, endF);
      return true;
    }
    case 'Sly Fox': {
      const step = Math.min(0.055, Math.max(0.038, c.g * 0.85));
      const d1 = isHurt || isCheer ? 4 : 2;
      const d2 = isHurt ? (pack ? 0 : 1) : isCheer ? 9 : 7;
      P(f(d1, 5), 0, 0.105, 1.68);
      P(f(d1, 4), 0, 0.095, 0.95);
      S(step, 1.05, f(d2, 5), 0.135, 1.62);
      return true;
    }
    case 'Panda': {
      const rootF = f(0, 2);
      P(rootF, 0, 0.09, 0.74, isHurt ? (pack ? f(-3, 2) : semi(rootF, -2)) : f(isCheer ? 4 : 2, 3));
      S(0.012, 0.66, f(isHurt ? 0 : 4, 2), 0.085);
      return true;
    }
    case 'Emperor Penguin': {
      const f2 = f(isHurt ? 2 : isCheer ? 9 : 7, 5);
      P(f(4, 5), 0, 0.058, 0.9);
      P(f2, 0.048, 0.078, 0.92);
      S(0.02, 0.62, f2, 0.098);
      return true;
    }
    case 'Corgi':
      S(0, 0.52, f(isHurt ? 2 : 0, 6), 0.04);
      P(f(isHurt ? 2 : 0, 5), 0, 0.05, 0.8);
      P(f(isHurt ? 0 : isCheer ? 7 : 4, 5), 0.055, 0.068, 0.82);
      return true;
    case 'Axolotl':
      S(0, 0.65, f(isHurt ? 0 : 2, 4), 0.045);
      P(f(isCheer ? 7 : 4, 4), 0.015, 0.11, 0.74, f(isHurt ? (pack ? -3 : -2) : 0, 4));
      return true;
    case 'Cairn Turtle': {
      const rootF = f(0, 2);
      S(0, 0.32, f(isHurt ? (pack ? -3 : -2) : 0, 2), 0.075, 0.34);
      P(rootF, 0.008, 0.105, 0.4, isHurt ? (pack ? f(-3, 2) : semi(rootF, -2)) : f(isCheer ? 4 : 2, 2));
      return true;
    }
    case 'Ember Tiger': {
      const start = f(isHurt ? 2 : 0, 3);
      P(start, 0, 0.098, 0.96, isHurt ? (pack ? f(-3, 3) : semi(start, -3)) : f(isCheer ? 7 : 4, 3));
      if (isDrumId(sVoice) && sVoice === 'crackle' && pack && pack.sfxPalette.matchLpHz <= 3000) {
        const cap = Math.round(pack.sfxPalette.matchLpHz * 1.2);
        for (let i = 0; i < 3; i++) {
          chip.noise({ at: c.t + 0.02 + i * 0.024, dur: 0.02, vol: 0.36 * g, short: true, filter: Math.min(cap, 1800 + i * 650), bus: 'sfx', tier: 'B', space: 'dry', pan: vc.pan });
        }
      } else {
        S(0.02, 0.64, f(isHurt ? (pack ? 0 : 1) : isCheer ? 9 : 7, 4), 0.075, 0.72);
      }
      return true;
    }
    case 'Plump Pig':
      P(f(isHurt ? 4 : 0, 4), 0, 0.052, 0.92);
      P(f(isHurt ? (pack ? 2 : 1) : isCheer ? 7 : 4, 4), 0.042, 0.068, 0.96);
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.048, 0.58 * g, 'sfx', vc.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 9 : 7, 4), c.t + 0.052, 0.076, { ...opt, vol: 0.74 * g });
      return true;
    case 'Bandit Raccoon': {
      const chitter = f(isHurt ? 2 : isCheer ? 7 : 4, 4);
      S(0, 0.6, f(isHurt ? 4 : 2, 4), 0.042, 0.74);
      P(chitter, 0.04, 0.078, 0.74, pack ? f(isHurt ? 0 : isCheer ? 9 : 7, 4) : semi(chitter, isHurt ? -3 : isCheer ? 5 : 2));
      return true;
    }
    case 'Crafty Platypus': {
      const start = f(isHurt ? 4 : 2, 4);
      P(start, 0, 0.105, 0.7, pack ? f(isHurt ? 0 : isCheer ? 9 : 4, 4) : semi(start, isHurt ? -4 : isCheer ? 7 : 4));
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.03, 0.5 * g, 'sfx', vc.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 7 : 4, 5), c.t + 0.028, 0.082, { ...opt, vol: 0.62 * g });
      return true;
    }
    case 'Chill Capybara': {
      const start = f(isHurt ? 4 : 2, 4);
      P(start, 0, 0.085, 0.96, pack ? f(isHurt ? 0 : isCheer ? 7 : 4, 4) : semi(start, isHurt ? -5 : isCheer ? 7 : 4));
      if (isDrumId(sVoice)) drum(sVoice, c.t + 0.032, 0.66 * g, 'sfx', vc.pan, false, 'B', 'dry');
      else note(sVoice, f(isHurt ? 0 : isCheer ? 9 : 7, 4), c.t + 0.034, 0.105, { ...opt, vol: 0.9 * g });
      return true;
    }
    case 'Sleepy Sloth': {
      const start = f(isCheer ? 7 : 4, 4);
      S(0, 0.78, f(isHurt ? 2 : 7, 4), 0.038, 0.8);
      P(start, 0.018, 0.085, 1.08, pack ? f(isHurt ? 0 : isCheer ? 9 : 2, 4) : semi(start, isHurt ? -4 : isCheer ? 3 : -2));
      return true;
    }
    case 'March Hare':
      S(0, 0.72, f(0, 5), 0.042, 0.76);
      P(f(isHurt ? 2 : 0, 5), 0.008, 0.056, 1.05);
      P(f(isHurt ? 0 : isCheer ? 7 : 4, 5), 0.056, 0.078, 1.1);
      return true;
    case 'Monkey':
      if (isHurt) {
        S(0, 0.58, f(2, 4), 0.048);
        P(f(4, 4), 0.008, 0.052, 0.72);
        P(f(0, 4), 0.054, 0.068, 0.66);
      } else if (isCheer) {
        S(0, 0.66, f(0, 4), 0.048, 0.64);
        if (isDrumId(sVoice)) drum(sVoice, c.t + 0.044, 0.54 * g, 'sfx', vc.pan, false, 'B', 'dry');
        P(f(0, 5), 0, 0.048, 0.84);
        P(f(4, 5), 0.042, 0.052, 0.88);
        P(f(7, 5), 0.082, 0.076, 0.96);
      } else {
        P(f(0, 5), 0, 0.056, 0.86);
        S(0.022, 0.68, f(2, 4), 0.05, 0.66);
        P(f(4, 5), 0.048, 0.072, 0.92);
      }
      return true;
  }
};
