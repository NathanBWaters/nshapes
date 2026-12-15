/**
 * Five original adaptive synthwave SongPack compositions + chord consonance helpers.
 * Pure data & deterministic classification only (zero AudioContext/React/storage).
 */
import { SONG_CATALOG } from './defaults';
import { degreeToSemis, hashOf } from './theory';
import type { DrumId, InstrumentId, SongId, SongPack, SongSfxPalette, SongSoloVoice, SongWeaponStyle, Space, WeaponRoleFamily } from './types';

export type SynthwaveSongId = Exclude<SongId, 'classic'>;

export const SYNTHWAVE_SONG_IDS: readonly SynthwaveSongId[] = [
  'velvet-guillotine', 'cloudline-drift', 'redline-interceptor', 'sunset-boulevard', 'orbital-drift',
];

export const isSynthwaveSong = (id: SongId): id is SynthwaveSongId => id !== 'classic';

const WEAPON_ROLE_FAMILIES: readonly WeaponRoleFamily[] = ['heavy', 'kinetic', 'shimmer', 'funk', 'pad', 'trick'];

const ROLE_GROUPS: Record<WeaponRoleFamily, readonly string[]> = {
  heavy: ['blast-powder', 'war-drum', 'rally-horn', 'revenge-linker', 'encore-mask', 'devils-bargain', 'tar-pit', 'fog-lantern', 'chain-gang', 'rust', 'bowling-ball', 'trash-compactor', 'giant-card'],
  kinetic: ['prismatic-ray', 'temporal-rift', 'cascade-core', 'echo-stone', 'web-weaver', 'neural-network', 'snowball', 'growth-seed', 'greedy-chest', 'twin-seed', 'card-lasso', 'falling-tiles'],
  shimmer: ['rainbow-charm', 'clarity-lens', 'crystal-orb', 'glass-sword', 'ice-block', 'catalyst-prism', 'fortunes-favor', 'fortunes-blessing', 'chrono-shard', 'collectors-album', 'keystone-crown', 'golden-goose'],
  funk: ['amplifier-coil', 'chain-reaction', 'long-fuse', 'flint-spark', 'hot-potato', 'chaos-shard', 'thorn-bush', 'connector', 'pinata', 'bingo-card', 'paint-roller'],
  pad: ['field-stone', 'life-vessel', 'life-link', 'cursed-idol', 'mending-charm', 'echo-chamber', 'soul-harvest', 'neat-freak'],
  trick: ['magnet', 'bounty-poster', 'mirror-shard', 'odd-one-out', 'tightrope', 'understudy', 'decoy', 'wild-card', 'seeker-lens', 'time-drop', 'board-pendulum', 'long-shot', 'polar-opposites'],
};

const WEAPON_ROLE_MAP: Readonly<Record<string, WeaponRoleFamily>> = Object.fromEntries(
  (Object.entries(ROLE_GROUPS) as [WeaponRoleFamily, readonly string[]][]).flatMap(([role, ids]) => ids.map((id) => [id, role]))
);

export const classifyWeaponRole = (weaponId: string): WeaponRoleFamily =>
  WEAPON_ROLE_MAP[weaponId] ?? WEAPON_ROLE_FAMILIES[hashOf(weaponId) % WEAPON_ROLE_FAMILIES.length];

// Shared chord voicing intervals (scale steps above chord root)
const V7 = [0, 2, 4, 6] as const;
const V9 = [0, 2, 4, 6, 8] as const;
const V11 = [0, 2, 4, 6, 10] as const;
const Vadd9 = [0, 2, 4, 8] as const;
const Vadd97 = [0, 2, 4, 7, 8] as const;
const V69 = [0, 2, 4, 5, 8] as const;
const V9sus4 = [0, 3, 4, 6, 8] as const;
const Vsus27 = [0, 1, 4, 6] as const;
const Vsus29 = [0, 1, 4, 6, 8] as const;
const V59 = [0, 4, 7, 8] as const;
const V147 = [0, 1, 4, 7] as const;
const V148 = [0, 1, 4, 8] as const;
const V347 = [0, 3, 4, 7] as const;
const V4689 = [0, 4, 6, 8, 9] as const;

const ws = (
  inst: InstrumentId, overdriveInst: InstrumentId, octave: number,
  articulation: SongWeaponStyle['articulation'], vol: number, space: Space, baseLpHz: number, accentDrum?: DrumId
): SongWeaponStyle => ({ inst, overdriveInst, octave, articulation, vol, space, baseLpHz, ...(accentDrum ? { accentDrum } : {}) });

const sv = (
  name: string, inst: InstrumentId, octave: number, vol: number, space: Space,
  glideSec: number, lpHz: number, phrases: readonly [string, string, string, string], climaxPhrase: string
): SongSoloVoice => ({ name, inst, octave, vol, space, glideSec, lpHz, phrases, climaxPhrase });

const pal = (
  tapInst: InstrumentId, tapDrum: DrumId, chordInst: InstrumentId, bellInst: InstrumentId,
  sparkleInst: InstrumentId, stabInst: InstrumentId, swellInst: InstrumentId,
  tapLpHz: number, matchLpHz: number, cueLpHz: number, tapOctave: number, chimeOctave: number,
  safeDegrees: readonly number[], impactAccentDrum?: DrumId
): SongSfxPalette => ({
  tapInst, tapDrum, chordInst, bellInst, sparkleInst, stabInst, swellInst,
  ...(impactAccentDrum ? { impactAccentDrum } : {}),
  tapLpHz, matchLpHz, cueLpHz, tapOctave, chimeOctave, safeDegrees,
});

const SAFE_HEX = [0, 2, 3, 4, 6] as const;
const OW_KICK = '....k.......k...';
const OW_SNARE = '....b.......b...';
const INTRO_DRUMS = 'k...b.h.k...b.h.';

export const SONG_PACKS: Record<SynthwaveSongId, SongPack> = {
  'velvet-guillotine': {
    meta: SONG_CATALOG['velvet-guillotine'], key: 7, tuningCents: 0, sidechainDepth: 0.72, sidechainReleaseSec: 0.19,
    filterHz: { overworld: 720, intro: 1050, battle: 3800, overdrive: 6200 },
    chords: [0, 0, 0, 6, 3, 3, 5, 4, 5, 6, 0, 2, 5, 3, 4, 6],
    voicings: [V7, V9, V7, V59, V7, V9, V7, V7, V9, Vadd9, V9, V7, V9, V9, V7, Vsus29],
    padInst: 'junoPad', chorusInst: 'retroBrass', arpInst: 'arpPluck', bassInstA: 'fmBass', bassInstB: 'fuzzBass', bassOctave: 2,
    bassPatterns: { overworld: '....R--.....5--.', intro: 'R-----..R-----..', battleA: 'R.R8.R7.R.8R.578', battleB: 'R8R8R8R8R8R8R878' },
    drumPatterns: { overworldKick: OW_KICK, overworldLightSnare: OW_SNARE, intro: INTRO_DRUMS, battleA: 'k.ohK.ohk.ohK.oh', battleB: 'k.ohC.ohk.ohC.oh' },
    transitionStyle: 'tomAndStutter', signatureHook: 'horrorOrgan',
    weaponStyles: {
      heavy: ws('retroBrass', 'fuzzBass', 3, 'stab', 0.85, 'hall', 1850, 'gatedSnare'),
      kinetic: ws('saw', 'shredLead', 4, 'arp', 0.88, 'echo', 2200, 'synthTom'),
      shimmer: ws('arpPluck', 'bell', 5, 'arp', 0.88, 'echo', 2600),
      funk: ws('clav', 'funkGuitar', 4, 'staccato', 0.9, 'room', 2400, 'clap'),
      pad: ws('organ', 'junoPad', 4, 'legato', 0.84, 'hall', 1650),
      trick: ws('vocalChop', 'retroBrass', 4, 'staccato', 0.86, 'hall', 2300, 'rim'),
    },
    soloVoiceA: sv('Slasher Chainsaw Lead', 'shredLead', 4, 0.94, 'echo', 0.045, 4600, ['0.24-67-.9764-2.', '7-9b-97-4.642-0.', '4.679-b-97647---', 'b.b.976424679-7.'], '79b-d-b979b-e---'),
    soloVoiceB: sv('Gothic Brass Inferno', 'retroBrass', 4, 0.92, 'hall', 0.06, 3600, ['4---6-7-.4-20---', '7---9-b-.7-64---', '0-2-4---6-7-9---', '9-7-6-4-7---b---'], '7-9-b---9-b-d---'),
    sfxPalette: pal('arpPluck', 'rim', 'arpPluck', 'bell', 'vibes', 'retroBrass', 'organ', 2600, 4200, 4200, 4, 5, SAFE_HEX, 'gatedSnare'),
  },

  'cloudline-drift': {
    meta: SONG_CATALOG['cloudline-drift'], key: 4, tuningCents: -4, sidechainDepth: 0.54, sidechainReleaseSec: 0.24,
    filterHz: { overworld: 580, intro: 920, battle: 2550, overdrive: 3600 },
    chords: [0, 6, 0, 4, 0, 2, 3, 6, 2, 6, 0, 4, 2, 3, 0, 6],
    voicings: [V9, Vadd9, V7, V7, V9, V9, Vsus27, Vadd9, V9, Vadd97, V9, V11, V9, V9sus4, V11, Vadd9],
    padInst: 'junoPad', chorusInst: 'strings', arpInst: 'arpPluck', bassInstA: 'synthBass', bassInstB: 'synthBass', bassOctave: 2,
    bassPatterns: { overworld: '....R---....5--.', intro: 'R-----..R---5-..', battleA: 'R.R.R8R.R.R.5.78', battleB: 'R.R.8.R.R.5.7.8.' },
    drumPatterns: { overworldKick: OW_KICK, overworldLightSnare: OW_SNARE, intro: INTRO_DRUMS, battleA: 'k.hhK.hok.hhK.hh', battleB: 'k.hhK.hok.hhC.ho' },
    transitionStyle: 'blipCascade', signatureHook: 'starlightBlip',
    weaponStyles: {
      heavy: ws('retroBrass', 'junoPad', 3, 'legato', 0.82, 'hall', 1650),
      kinetic: ws('arpPluck', 'celesta', 4, 'arp', 0.88, 'echo', 1950),
      shimmer: ws('celesta', 'bell', 5, 'arp', 0.9, 'hall', 2400),
      funk: ws('pluck', 'vibes', 4, 'staccato', 0.9, 'echo', 1850, 'shaker'),
      pad: ws('junoPad', 'choir', 4, 'legato', 0.84, 'hall', 1600),
      trick: ws('flute', 'glass', 5, 'legato', 0.84, 'echo', 2100),
    },
    soloVoiceA: sv('Velvet Sunset Glide', 'cosmicLead', 4, 1.52, 'echo', 0.11, 3400, ['9---7-4-2---0---', '4-7-9---7-4-2-0.', '7---b-9-7---4---', '0-4-7-9-b---9-7.'], '7-9-b---d-b-9-7-'),
    soloVoiceB: sv('Horizon Warm Brass', 'retroBrass', 4, 1.36, 'hall', 0.08, 3100, ['0---4---7---4---', '2---4-7-9---7---', '4---7-9-b---7---', '7---4-2-4---7---'], '4-7-9---b-9-7---'),
    sfxPalette: pal('arpPluck', 'brushSnare', 'harp', 'vibes', 'celesta', 'retroBrass', 'junoPad', 2100, 2900, 3200, 4, 4, SAFE_HEX),
  },

  'redline-interceptor': {
    meta: SONG_CATALOG['redline-interceptor'], key: 2, tuningCents: 0, sidechainDepth: 0.68, sidechainReleaseSec: 0.16,
    filterHz: { overworld: 720, intro: 1100, battle: 4400, overdrive: 6800 },
    chords: [0, 0, 0, 0, 6, 6, 3, 4, 5, 5, 2, 2, 6, 6, 0, 4],
    voicings: [V59, V7, V9, V347, V147, Vadd9, V7, V7, V7, V9, Vadd9, V9, V148, Vadd97, V9, V7],
    padInst: 'junoPad', chorusInst: 'retroBrass', arpInst: 'arpPluck', bassInstA: 'synthBass', bassInstB: 'fuzzBass', bassOctave: 2,
    bassPatterns: { overworld: '....R--.....7--.', intro: 'R-----..R---7-..', battleA: 'RR8RRR8RRR8RR78R', battleB: 'RR8R5R8RRR8R78R8' },
    drumPatterns: { overworldKick: OW_KICK, overworldLightSnare: OW_SNARE, intro: INTRO_DRUMS, battleA: 'khohKhohkhohKhoh', battleB: 'khohChohkhohChoh' },
    transitionStyle: 'simmonsTom', signatureHook: 'outrunBrass',
    weaponStyles: {
      heavy: ws('retroBrass', 'brassStab', 3, 'stab', 0.86, 'hall', 2200, 'synthTom'),
      kinetic: ws('arpPluck', 'shredLead', 4, 'arp', 0.88, 'echo', 2700, 'synthTom'),
      shimmer: ws('bell', 'arpPluck', 5, 'arp', 0.88, 'echo', 3100),
      funk: ws('saw', 'retroBrass', 4, 'staccato', 0.9, 'room', 2500, 'clap'),
      pad: ws('strings', 'junoPad', 4, 'legato', 0.84, 'hall', 2000),
      trick: ws('shredLead', 'cosmicLead', 4, 'staccato', 0.86, 'echo', 2800, 'gatedSnare'),
    },
    soloVoiceA: sv('Turbo 80s Shred Guitar', 'shredLead', 4, 0.95, 'echo', 0.04, 5200, ['02467---97647-4.', '79b-b9764679b---', 'b.97642024679---', '4679b-d-b979b-e.'], '79bd-b979bd-e---'),
    soloVoiceB: sv('Outrun Horizon Twin-Lead', 'cosmicLead', 4, 0.92, 'echo', 0.065, 4200, ['7---9-b-7---4---', '4-6-7---9-b-d---', '9---7-4-6-7-9---', 'b-9-7-6-7-9-b---'], '79bd-b979bd-e---'),
    sfxPalette: pal('arpPluck', 'tick', 'arpPluck', 'cosmicLead', 'cosmicLead', 'retroBrass', 'junoPad', 3200, 4600, 4800, 5, 5, SAFE_HEX, 'synthTom'),
  },

  'sunset-boulevard': {
    meta: SONG_CATALOG['sunset-boulevard'], key: 9, tuningCents: 0, sidechainDepth: 0.7, sidechainReleaseSec: 0.21,
    filterHz: { overworld: 720, intro: 1040, battle: 3600, overdrive: 5400 },
    chords: [0, 0, 3, 3, 5, 6, 0, 4, 5, 5, 6, 6, 0, 3, 5, 6],
    voicings: [V9, V7, V7, V9, V7, Vadd9, V9, V7, V9, V7, Vadd9, V69, V9, V9, V9, V9sus4],
    padInst: 'junoPad', chorusInst: 'retroBrass', arpInst: 'funkGuitar', bassInstA: 'fmBass', bassInstB: 'fmBass', bassOctave: 2,
    bassPatterns: { overworld: '....R--.....3--.', intro: 'R-----..R---5-..', battleA: 'R..R8.R.R.7.5.8.', battleB: 'R.8R.7R.R8.75.8.' },
    drumPatterns: { overworldKick: OW_KICK, overworldLightSnare: OW_SNARE, intro: INTRO_DRUMS, battleA: 'k.h.K.h.k.h.K.oh', battleB: 'k.hhC.h.k.hhC.oh' },
    transitionStyle: 'funkTom', signatureHook: 'vocalChop',
    weaponStyles: {
      heavy: ws('retroBrass', 'brassStab', 3, 'stab', 0.85, 'hall', 2100, 'clap'),
      kinetic: ws('funkGuitar', 'clav', 4, 'staccato', 0.88, 'room', 2800, 'shaker'),
      shimmer: ws('vibes', 'celesta', 5, 'arp', 0.88, 'hall', 2600),
      funk: ws('vocalChop', 'funkGuitar', 4, 'staccato', 0.9, 'hall', 2500, 'synthTom'),
      pad: ws('junoPad', 'retroBrass', 4, 'legato', 0.84, 'hall', 1900),
      trick: ws('clav', 'vocalChop', 4, 'staccato', 0.86, 'echo', 2700, 'rim'),
    },
    soloVoiceA: sv('Ocean Drive Sunset Lead', 'cosmicLead', 4, 0.92, 'echo', 0.085, 3400, ['4-7-9---7-6-4---', '0.24-7--6-4-2-0.', '7---9-b-9-7-6-4.', '2-4-6-7-9---7---'], '7-9-b---9-7-9-b-'),
    soloVoiceB: sv('Miami Boogie Funk Guitar', 'funkGuitar', 4, 0.9, 'room', 0.02, 3800, ['0.02.4.6.7.64.2.', '4.67.9.76.42.0.2', '7.7.64.20.24.67.', '024.679.7.6.4.7.'], '7.9.b-976.7.9-b.'),
    sfxPalette: pal('funkGuitar', 'hat', 'funkGuitar', 'vibes', 'celesta', 'retroBrass', 'junoPad', 3200, 4400, 4400, 4, 4, SAFE_HEX, 'clap'),
  },

  'orbital-drift': {
    meta: SONG_CATALOG['orbital-drift'], key: 0, tuningCents: -8, sidechainDepth: 0.48, sidechainReleaseSec: 0.28,
    filterHz: { overworld: 640, intro: 920, battle: 2350, overdrive: 3400 },
    chords: [0, 0, 2, 2, 3, 3, 6, 4, 2, 2, 3, 3, 0, 6, 2, 3],
    voicings: [V9, V11, V9, V4689, V9sus4, Vadd9, V9, V9, V9, V7, Vadd9, V9sus4, V9, V9, V9, V9sus4],
    padInst: 'junoPad', chorusInst: 'choir', arpInst: 'arpPluck', bassInstA: 'synthBass', bassInstB: 'synthBass', bassOctave: 2,
    bassPatterns: { overworld: '....R---....5---', intro: 'R-----..R-----5-', battleA: 'R.R.R.5.R.R.7.8.', battleB: 'R.R.5.8.R.R.7.5.' },
    drumPatterns: { overworldKick: OW_KICK, overworldLightSnare: OW_SNARE, intro: 'k...b...k..hb..h', battleA: 'k.h.K.h.k.h.K.oh', battleB: 'k.hhK.h.k.hhK.oh' },
    transitionStyle: 'zeroGPhaser', signatureHook: 'cosmicArp',
    weaponStyles: {
      heavy: ws('junoPad', 'retroBrass', 3, 'legato', 0.82, 'hall', 1450),
      kinetic: ws('arpPluck', 'celesta', 4, 'arp', 0.88, 'echo', 1950),
      shimmer: ws('bell', 'glass', 5, 'arp', 0.9, 'hall', 2350),
      funk: ws('vibes', 'arpPluck', 4, 'staccato', 0.9, 'echo', 1850),
      pad: ws('choir', 'junoPad', 4, 'legato', 0.84, 'hall', 1500),
      trick: ws('harp', 'bell', 5, 'arp', 0.86, 'echo', 2100),
    },
    soloVoiceA: sv('Stratosphere Singing Lead', 'cosmicLead', 4, 1.02, 'echo', 0.12, 2550, ['4---7---9---7---', '7-9-b---9-7-4---', '2---4-7-9---b---', 'b---9-7-4---2-0.'], '7---b---d-b-9-e-'),
    soloVoiceB: sv('Crystalline Starlight Cascade', 'arpPluck', 4, 0.98, 'echo', 0.03, 2900, ['0.2.4.7.9.7.4.2.', '7.4.2.0.4.7.9.b.', '4.7.9.b.9.7.4.7.', 'b.9.7.4.2.4.7---'], '02479.7.479bd---'),
    sfxPalette: pal('celesta', 'brushSnare', 'vibes', 'arpPluck', 'bell', 'retroBrass', 'junoPad', 2200, 2800, 3000, 4, 4, SAFE_HEX),
  },
};

export const songChordVoicing = (pack: SongPack, bar: number): readonly number[] => {
  const len = pack.voicings.length || 16;
  return pack.voicings[((bar % len) + len) % len] ?? V7;
};

export const songSafeLadderDegree = (pack: SongPack, rung: number): number => {
  const safe = pack.sfxPalette.safeDegrees;
  const n = Math.max(1, safe.length);
  const clamped = Math.max(0, Math.floor(rung));
  return (safe[clamped % n] ?? 0) + Math.floor(clamped / n) * 7;
};

/** True when `absDeg` respects hexatonic rules (zero deg-5 on Cloudline Drift) and avoids ±1 semitone chord clashes. */
export const isConsonantOnBar = (pack: SongPack, barAt: number, root: number, absDeg: number): boolean => {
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

/** Snap any scale degree to the nearest chord-consonant, mode-safe degree on a Synthwave bar. */
export const snapConsonantDegree = (pack: SongPack, barAt: number, root: number, absDeg: number): number => {
  if (isConsonantOnBar(pack, barAt, root, absDeg)) return absDeg;
  for (const delta of [1, -1, 2, -2, 3, -3]) {
    if (isConsonantOnBar(pack, barAt, root, absDeg + delta)) return absDeg + delta;
  }
  const v0 = songChordVoicing(pack, barAt)[0] ?? 0;
  return root + v0 + Math.floor((absDeg - root) / 7) * 7;
};

/** Resolve a canonical chord-relative step onto the active Synthwave bar's voicing with consonance snapping. */
export const resolveSongChordDegree = (pack: SongPack, barAt: number, root: number, stepAboveRoot: number): number => {
  const v = songChordVoicing(pack, barAt);
  const oct = Math.floor(stepAboveRoot / 7);
  const rem = ((stepAboveRoot % 7) + 7) % 7;
  const idx = rem === 0 ? 0 : rem === 2 ? 1 : rem === 4 ? 2 : rem === 6 ? 3 : -1;
  const mapped = idx >= 0 ? root + (v[idx] ?? rem) + oct * 7 : root + stepAboveRoot;
  return snapConsonantDegree(pack, barAt, root, mapped);
};

/** Monotonically climbing 1-octave-wrapped ladder guaranteed consonant against the active Synthwave bar. */
export const chordConsonantLadderDegree = (pack: SongPack, barAt: number, root: number, rungIdx: number): number => {
  const tones: number[] = [];
  for (const raw of pack.sfxPalette.safeDegrees) {
    const d = ((raw % 7) + 7) % 7;
    if (!tones.includes(d) && isConsonantOnBar(pack, barAt, root, d)) tones.push(d);
  }
  if (tones.length < 4) {
    for (const iv of songChordVoicing(pack, barAt)) {
      const d = (((root + iv) % 7) + 7) % 7;
      if (!tones.includes(d) && !(pack.meta.id === 'cloudline-drift' && d === 5)) tones.push(d);
    }
  }
  tones.sort((a, b) => a - b);
  const n = Math.max(1, tones.length);
  const clamped = Math.max(0, Math.floor(rungIdx));
  return (tones[clamped % n] ?? 0) + 7 * Math.floor(clamped / n);
};

const CUE_INST_SLOT: Partial<Record<InstrumentId, keyof Pick<SongSfxPalette, 'tapInst' | 'chordInst' | 'bellInst' | 'sparkleInst' | 'stabInst' | 'swellInst'>>> = {
  kalimba: 'tapInst', pluck: 'tapInst', pizz: 'tapInst', toy: 'tapInst',
  harp: 'chordInst', marimba: 'chordInst', steel: 'chordInst', banjo: 'chordInst',
  bell: 'bellInst', chip: 'bellInst', chipSoft: 'bellInst', saw: 'bellInst',
  glock: 'sparkleInst', musicbox: 'sparkleInst',
  brass: 'stabInst', brassStab: 'stabInst', horn: 'stabInst',
  strings: 'swellInst', choir: 'swellInst',
};

export const adaptCueInstrument = (inst: InstrumentId, pack: SongPack): InstrumentId => {
  const slot = CUE_INST_SLOT[inst];
  return slot ? pack.sfxPalette[slot] : inst;
};

export const getSongPack = (id: SongId): SongPack | null => (isSynthwaveSong(id) ? SONG_PACKS[id] : null);
