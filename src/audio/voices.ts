/**
 * Every weapon is a member of the band, and every evolution amplifies its voice.
 * Weapon seed rows live canonically in `defaults.ts` (`WEAPON_SEED_ROWS`).
 */
import type { InstrumentId } from './instruments';
import { getActiveAudioConfig, rawSeatOf, WEAPON_SEED_ROWS, type WeaponVoiceConfig } from './config';
import { hashOf } from './theory';
import type { EvolutionGroove, EvolutionVariantIndex, WeaponVoice } from './types';

export type { EvolutionGroove, EvolutionVariantIndex, WeaponVoice };

export const WEAPON_VOICES: Record<string, WeaponVoice> = {
  ...Object.fromEntries(
    Object.entries(WEAPON_SEED_ROWS).map(([id, [inst, octave, riff, why, extra]]) => [
      id, { inst, octave, riff, why, pan: rawSeatOf(id), ...extra },
    ])
  ),
  // Master Plan v3 Summit Peak Shop-Discovery Weapons (strictly <= 2,400 Hz Tier-B safe!)
  'proximity-mine': {
    inst: 'clav',
    octave: 3,
    riff: '0...0..4..7.....',
    beat: 'x...x...x..x....',
    drum: 'tick',
    drum2: 'timpani',
    pan: rawSeatOf('proximity-mine'),
    why: 'A ticking detonator snapping into a crisp crater blast.',
  },
  'mirror-splitter': {
    inst: 'celesta',
    octave: 5,
    riff: '0.4.7.9.7.4.0...',
    pan: rawSeatOf('mirror-splitter'),
    why: 'A bright crystal ping bending a laser ninety degrees.',
  },
  'oil-canister': {
    inst: 'sub',
    octave: 2,
    riff: '0---2---4---0---',
    beat: '..x...x...x...x.',
    drum: 'crackle',
    pan: rawSeatOf('oil-canister'),
    why: 'Slick low bass igniting into a crackling wildfire.',
  },
  'bonsai-sapling': {
    inst: 'kalimba',
    octave: 4,
    riff: '0..2..4..7..9...',
    pan: rawSeatOf('bonsai-sapling'),
    why: 'Warm wooden kalimba notes blooming toward harvest.',
  },
};

const FALLBACK_INSTS: InstrumentId[] = ['pluck', 'marimba', 'kalimba', 'pizz', 'celesta', 'vibes', 'harp', 'steel'];
const FALLBACK_STEPS = [0, 2, 4, 7, 9];
const fallbackVoice = (id: string): WeaponVoice => {
  let h = hashOf(id);
  const next = (n: number) => {
    h = (Math.imul(h, 1103515245) + 12345) >>> 0;
    return (h >>> 8) % n;
  };
  const riff = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 && next(3) > 0 ? String(FALLBACK_STEPS[next(5)]) : '.')).join('');
  return { inst: FALLBACK_INSTS[next(FALLBACK_INSTS.length)], octave: 4 + next(2), riff: riff.replace(/^\./, '0'), pan: rawSeatOf(id), why: 'A voice made from its name.' };
};

const made = new Map<string, WeaponVoice>();
export const weaponVoice = (id: string): WeaponVoice => {
  const known = WEAPON_VOICES[id] ?? made.get(id);
  if (known) return known;
  const voice = fallbackVoice(id);
  made.set(id, voice);
  return voice;
};

export const activeWeaponVoice = (
  id: string
): WeaponVoice & Pick<WeaponVoiceConfig, 'enabled' | 'riffEnabled' | 'stingEnabled' | 'drumEnabled' | 'gain'> => {
  const cfg = getActiveAudioConfig().weapons[id];
  if (cfg) {
    return {
      inst: cfg.inst, octave: cfg.octave, riff: cfg.riff,
      beat: cfg.drum || cfg.drum2 ? cfg.beat : undefined,
      drum: cfg.drum || undefined, drum2: cfg.drum2 || undefined,
      pan: cfg.pan, why: cfg.why,
      enabled: cfg.enabled, riffEnabled: cfg.riffEnabled, stingEnabled: cfg.stingEnabled, drumEnabled: cfg.drumEnabled, gain: cfg.gain,
    };
  }
  return { ...weaponVoice(id), enabled: true, riffEnabled: true, stingEnabled: true, drumEnabled: true, gain: 1 };
};

export const riffNotes = (riff: string): [step: number, at: number, len: number][] => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const c = riff[i];
    if (c === undefined || c < '0' || c > '9') continue;
    let len = 1;
    while (i + len < 16 && riff[i + len] === '-') len++;
    out.push([c.charCodeAt(0) - 48, i, len]);
  }
  return out;
};

export const stingOf = (voice: WeaponVoice): number[] => {
  const seen: number[] = [];
  for (const [step] of riffNotes(voice.riff)) if (!seen.includes(step)) seen.push(step);
  const run = seen.slice(0, 4);
  return run.length > 1 ? run : [run[0] ?? 0, (run[0] ?? 0) + 4];
};

// ─── Evolutions ─────────────────────────────────────────────────────────────

export interface EvolutionTheme {
  weaponId: string;
  variantIndex: EvolutionVariantIndex;
  weapons: [string];
  fanfare: number[];
  lift: number;
  brighten: number;
  groove: EvolutionGroove;
  insts: [InstrumentId, InstrumentId];
}

const LIFTS = [2, 3, 4, 5, 7] as const;
const SLOW: InstrumentId[] = ['strings', 'choir', 'glass', 'theremin', 'sub', 'horn'];
const fanfareInst = (inst: InstrumentId): InstrumentId => (SLOW.includes(inst) ? 'brass' : inst);

const VARIANT_COMPANIONS: Record<EvolutionVariantIndex, readonly InstrumentId[]> = {
  0: ['brass', 'glock', 'bell', 'marimba'],
  1: ['vibes', 'flute', 'harp', 'kalimba'],
  2: ['celesta', 'saw', 'steel', 'musicbox'],
};

const VARIANT_ANSWERS: Record<EvolutionVariantIndex, readonly (readonly number[])[]> = {
  0: [[4, 7], [2, 7], [4, 9], [7, 9], [2, 4, 7], [0, 4, 7]],
  1: [[4, 6, 7], [5, 4, 7], [4, 7, 6], [2, 6, 4], [4, 5, 9], [6, 4, 9]],
  2: [[0, 2, 4, 7], [2, 4, 7, 9], [0, 4, 7, 9], [4, 7, 9, 11], [2, 7, 4, 9], [0, 4, 2, 7]],
};

const pickCompanion = (variantIndex: EvolutionVariantIndex, lead: InstrumentId, h: number): InstrumentId => {
  const pool = VARIANT_COMPANIONS[variantIndex];
  const start = (h >>> 5) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const candidate = pool[(start + i) % pool.length];
    if (candidate !== lead) return candidate;
  }
  return pool[start];
};

export const evolutionTheme = (evoId: string, weaponId: string, variantIndex: EvolutionVariantIndex = 0): EvolutionTheme => {
  const h = hashOf(evoId);
  const v = weaponVoice(weaponId);
  const leadInst = fanfareInst(v.inst);
  const baseSting = stingOf(v);
  const patterns = VARIANT_ANSWERS[variantIndex];
  const pattern = patterns[(h >>> 9) % patterns.length];
  const anchor = variantIndex === 1 ? baseSting[baseSting.length - 1] % 3 : variantIndex === 2 ? baseSting[0] % 2 : 0;
  const preClimax = [...baseSting, ...pattern.map((step) => step + anchor)];
  if (preClimax.length < 4) preClimax.push(4);
  const peak = Math.max(...preClimax);
  const baseClimax = 7 + ((h >>> 13) % 3) * 2;
  const groove: EvolutionGroove =
    variantIndex === 0 ? 'fourFloor' : variantIndex === 1 ? 'gallop' : ((h >>> 2) & 1) === 0 ? 'breakbeat' : 'march';
  return {
    weaponId, variantIndex, weapons: [weaponId],
    fanfare: [...preClimax, baseClimax >= peak ? baseClimax : peak + 2],
    lift: LIFTS[(h + variantIndex) % LIFTS.length],
    brighten: variantIndex === 0 ? 1 : variantIndex === 1 ? 1 + ((h >>> 3) % 2) : 2,
    groove,
    insts: [leadInst, pickCompanion(variantIndex, leadInst, h)],
  };
};
