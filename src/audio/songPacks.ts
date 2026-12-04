/**
 * Five original adaptive synthwave SongPack compositions for NShapes.
 *
 * Each track blends ~70% primary reference-track DNA (rhythm pocket, harmonic
 * grammar, timbre, spectral tilt, transition signature, and climax architecture)
 * with ~30% shared album DNA (mid-tempo 102–126 BPM corridor, 3-stage Beat-1 ->
 * Beats 1&3 -> 4-on-floor escalation, kick-keyed sidechain breathing, 80s drum
 * lineage, mono-locked analog bass spine, and 2-Evo dueling solos).
 *
 * Pure data & deterministic classification only (zero AudioContext, React, or
 * storage side effects).
 *
 * Pattern legends (strictly 16 characters = 1 bar of 16th notes):
 * - Drums: `k` synthKick · `K` synthKick+gatedSnare · `C` synthKick+gatedSnare+clap
 *          `s` gatedSnare · `b` brushSnare · `h` hat · `o` openHat · `c` clap · `.` rest
 * - Bass:  `R` root (0) · `3` third (+2) · `5` fifth (+4) · `7` seventh (+6) · `8` octave (+7)
 *          `-` sustain · `.` rest
 * - Solos: `0`–`9` = 0–9 scale steps above chord root · `a`–`e` = 10–14 steps above root
 *          `-` hold · `.` rest
 */
import { SONG_CATALOG } from './defaults';
import { hashOf } from './theory';
import type { InstrumentId, SongId, SongPack, WeaponRoleFamily } from './types';

export type SynthwaveSongId = Exclude<SongId, 'classic'>;

export const SYNTHWAVE_SONG_IDS: readonly SynthwaveSongId[] = [
  'velvet-guillotine',
  'cloudline-drift',
  'redline-interceptor',
  'sunset-boulevard',
  'orbital-drift',
];

export const isSynthwaveSong = (id: SongId): id is SynthwaveSongId => id !== 'classic';

const WEAPON_ROLE_FAMILIES: readonly WeaponRoleFamily[] = [
  'heavy',
  'kinetic',
  'shimmer',
  'funk',
  'pad',
  'trick',
];

/**
 * Explicit musical role classification for all 60 Armory weapons in `WEAPON_VOICES`,
 * grouping weapons by instrument family and rhythmic/harmonic job so every loadout
 * forms a distinct, balanced synthwave ensemble inside each song.
 */
const WEAPON_ROLE_MAP: Readonly<Record<string, WeaponRoleFamily>> = {
  // heavy — brass slams, war horns, gothic organ, low-end sub & industrial power hits
  'blast-powder': 'heavy',
  'war-drum': 'heavy',
  'rally-horn': 'heavy',
  'revenge-linker': 'heavy',
  'encore-mask': 'heavy',
  'devils-bargain': 'heavy',
  'tar-pit': 'heavy',
  'fog-lantern': 'heavy',
  'chain-gang': 'heavy',
  rust: 'heavy',

  // kinetic — lasers, arpeggio engines, rolling cascades & accelerating chains
  'prismatic-ray': 'kinetic',
  'temporal-rift': 'kinetic',
  'cascade-core': 'kinetic',
  'echo-stone': 'kinetic',
  'web-weaver': 'kinetic',
  'neural-network': 'kinetic',
  snowball: 'kinetic',
  'growth-seed': 'kinetic',
  'greedy-chest': 'kinetic',
  'twin-seed': 'kinetic',

  // shimmer — celesta, crystalline bells, glass harmonica & starlight chimes
  'rainbow-charm': 'shimmer',
  'clarity-lens': 'shimmer',
  'crystal-orb': 'shimmer',
  'glass-sword': 'shimmer',
  'ice-block': 'shimmer',
  'catalyst-prism': 'shimmer',
  'fortunes-favor': 'shimmer',
  'fortunes-blessing': 'shimmer',
  'fortune-token': 'shimmer',
  'chrono-shard': 'shimmer',
  'collectors-album': 'shimmer',

  // funk — syncopated clavinet, tight plucks, bouncy mallets & choppy grooves
  'amplifier-coil': 'funk',
  'chain-reaction': 'funk',
  'long-fuse': 'funk',
  'flint-spark': 'funk',
  'hot-potato': 'funk',
  'chaos-shard': 'funk',
  'chaos-conduit': 'funk',
  'thorn-bush': 'funk',
  connector: 'funk',
  pinata: 'funk',

  // pad — warm strings, choir swells, legato harps & airy sustain halos
  'field-stone': 'pad',
  'life-vessel': 'pad',
  'life-link': 'pad',
  'cursed-idol': 'pad',
  'mending-charm': 'pad',
  'grace-conduit': 'pad',
  'second-chance': 'pad',
  'echo-chamber': 'pad',
  'soul-harvest': 'pad',

  // trick — sly solo voices, sliding theremin, whistles, sneaky blips & gambles
  magnet: 'trick',
  'bounty-poster': 'trick',
  'mirror-shard': 'trick',
  'odd-one-out': 'trick',
  tightrope: 'trick',
  understudy: 'trick',
  decoy: 'trick',
  'wild-card': 'trick',
  'seeker-lens': 'trick',
  'time-drop': 'trick',
};

/**
 * Deterministically map any weapon id (all 60 Armory weapons explicitly + hash
 * fallback for unknown/future ids) to one of the 6 synthwave ensemble roles.
 */
export const classifyWeaponRole = (weaponId: string): WeaponRoleFamily => {
  const known = WEAPON_ROLE_MAP[weaponId];
  if (known) return known;
  return WEAPON_ROLE_FAMILIES[hashOf(weaponId) % WEAPON_ROLE_FAMILIES.length];
};

export const SONG_PACKS: Record<SynthwaveSongId, SongPack> = {
  // ── 1. Velvet Guillotine ──────────────────────────────────────────────────
  // 70% Looking For Tracy Tzu (Carpenter Brut) + 30% Shared Playlist DNA
  // 108 BPM · G Minor (Aeolian) · French-electro funk stomp, slap -> fuzz bass,
  // Ebmaj9 strobe-disco chorus whiplash, horror organ hook & slasher-brass duel.
  'velvet-guillotine': {
    meta: SONG_CATALOG['velvet-guillotine'],
    key: 7,
    tuningCents: 0,
    sidechainDepth: 0.72,
    sidechainReleaseSec: 0.19,
    filterHz: {
      overworld: 620,
      intro: 1450,
      battle: 3800,
      overdrive: 6200,
    },
    // Section A: | Gm7 | Gm9 | Gm7 | F5/G | Cm7 | Cm9 | Ebmaj7 | Dm7 |
    // Section B: | Ebmaj9 | Fadd9 | Gm9 | Bbmaj7 | Ebmaj9 | Cm9 | Dm7 | Fsus2/9 |
    chords: [0, 0, 0, 6, 3, 3, 5, 4, 5, 6, 0, 2, 5, 3, 4, 6],
    voicings: [
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 4, 7, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 1, 4, 6, 8],
    ],
    padInst: 'junoPad',
    chorusInst: 'retroBrass',
    arpInst: 'arpPluck',
    bassInstA: 'fmBass',
    bassInstB: 'fuzzBass',
    bassOctave: 2,
    bassPatterns: {
      overworld: 'R---............',
      intro: 'R.R.8...R.7.5.8.',
      battleA: 'R.R8.R7.R.8R.578',
      battleB: 'R8R8R8R8R8R8R878',
    },
    drumPatterns: {
      overworldKick: 'k...............',
      overworldLightSnare: '....b.......b...',
      intro: 'k.h.h.h.k.h.s.o.',
      battleA: 'k.ohK.ohk.ohK.oh',
      battleB: 'k.ohC.ohk.ohC.oh',
    },
    transitionStyle: 'tomAndStutter',
    signatureHook: 'horrorOrgan',
    weaponStyles: {
      heavy: {
        inst: 'retroBrass',
        overdriveInst: 'fuzzBass',
        octave: 3,
        articulation: 'stab',
        vol: 0.92,
        space: 'hall',
        baseLpHz: 1850,
        accentDrum: 'gatedSnare',
      },
      kinetic: {
        inst: 'saw',
        overdriveInst: 'shredLead',
        octave: 4,
        articulation: 'arp',
        vol: 0.84,
        space: 'echo',
        baseLpHz: 2200,
        accentDrum: 'synthTom',
      },
      shimmer: {
        inst: 'arpPluck',
        overdriveInst: 'bell',
        octave: 5,
        articulation: 'arp',
        vol: 0.78,
        space: 'echo',
        baseLpHz: 2600,
      },
      funk: {
        inst: 'clav',
        overdriveInst: 'funkGuitar',
        octave: 4,
        articulation: 'staccato',
        vol: 0.88,
        space: 'room',
        baseLpHz: 2400,
        accentDrum: 'clap',
      },
      pad: {
        inst: 'organ',
        overdriveInst: 'junoPad',
        octave: 4,
        articulation: 'legato',
        vol: 0.82,
        space: 'hall',
        baseLpHz: 1650,
      },
      trick: {
        inst: 'vocalChop',
        overdriveInst: 'retroBrass',
        octave: 4,
        articulation: 'staccato',
        vol: 0.86,
        space: 'hall',
        baseLpHz: 2300,
        accentDrum: 'rim',
      },
    },
    soloVoiceA: {
      name: 'Slasher Chainsaw Lead',
      inst: 'shredLead',
      octave: 4,
      vol: 0.94,
      space: 'echo',
      glideSec: 0.045,
      lpHz: 4600,
      phrases: [
        '0.24-67-.9764-2.',
        '7-9b-97-4.642-0.',
        '4.679-b-97647---',
        'b.b.976424679-7.',
      ],
      climaxPhrase: '79b-d-b979b-e---',
    },
    soloVoiceB: {
      name: 'Gothic Brass Inferno',
      inst: 'retroBrass',
      octave: 4,
      vol: 0.92,
      space: 'hall',
      glideSec: 0.06,
      lpHz: 3600,
      phrases: [
        '4---6-7-.4-20---',
        '7---9-b-.7-64---',
        '0-2-4---6-7-9---',
        '9-7-6-4-7---b---',
      ],
      climaxPhrase: '7-9-b---9-b-d---',
    },
    sfxPalette: {
      tapInst: 'clav',
      tapDrum: 'rim',
      chordInst: 'arpPluck',
      bellInst: 'retroBrass',
      sparkleInst: 'shredLead',
      stabInst: 'retroBrass',
      swellInst: 'organ',
      impactAccentDrum: 'gatedSnare',
      tapLpHz: 3200,
      matchLpHz: 4600,
      cueLpHz: 4800,
      tapOctave: 4,
      chimeOctave: 5,
      safeDegrees: [0, 2, 3, 4, 6, 7, 9],
    },
  },

  // ── 2. Cloudline Drift ────────────────────────────────────────────────────
  // 70% Descend (Emil Rottmayer) + 30% Shared Playlist DNA
  // 110 BPM · E Minor Hexatonic (zero degree-5 chord tensions!) · -4c cassette
  // warmth, Bar-6 Gmaj9 sunrise lift, velvety Juno pads & resonant blip cascades.
  'cloudline-drift': {
    meta: SONG_CATALOG['cloudline-drift'],
    key: 4,
    tuningCents: -4,
    sidechainDepth: 0.54,
    sidechainReleaseSec: 0.24,
    filterHz: {
      overworld: 580,
      intro: 1200,
      battle: 2350,
      overdrive: 3400,
    },
    // Section A: | Em9 | Dadd9 | Em7 | Bm7 | Em9 | Gmaj9 (Bar-6 sunrise!) | A7sus2 | Dadd9 |
    // Section B: | Gmaj9 | Dadd9 | Em9 | Bm11 | Gmaj9 | A9sus4 | Em11 | Dadd9 |
    chords: [0, 6, 0, 4, 0, 2, 3, 6, 2, 6, 0, 4, 2, 3, 0, 6],
    voicings: [
      [0, 2, 4, 6, 8],
      [0, 2, 4, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 1, 4, 6],
      [0, 2, 4, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 7, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 10],
      [0, 2, 4, 6, 8],
      [0, 3, 4, 6, 8],
      [0, 2, 4, 6, 10],
      [0, 2, 4, 8],
    ],
    padInst: 'junoPad',
    chorusInst: 'strings',
    arpInst: 'arpPluck',
    bassInstA: 'synthBass',
    bassInstB: 'synthBass',
    bassOctave: 2,
    bassPatterns: {
      overworld: 'R-------........',
      intro: 'R.R.5...R.R.8.5.',
      battleA: 'R.R.R8R.R.R.5.78',
      battleB: 'R.R.8.R.R.5.7.8.',
    },
    drumPatterns: {
      overworldKick: 'k...............',
      overworldLightSnare: '....b.......b...',
      intro: 'k.h.b.h.k.h.b.ho',
      battleA: 'k.hhK.hok.hhK.hh',
      battleB: 'k.hhK.hok.hhC.ho',
    },
    transitionStyle: 'blipCascade',
    signatureHook: 'starlightBlip',
    weaponStyles: {
      heavy: {
        inst: 'retroBrass',
        overdriveInst: 'junoPad',
        octave: 3,
        articulation: 'legato',
        vol: 0.84,
        space: 'hall',
        baseLpHz: 1650,
      },
      kinetic: {
        inst: 'arpPluck',
        overdriveInst: 'celesta',
        octave: 4,
        articulation: 'arp',
        vol: 0.82,
        space: 'echo',
        baseLpHz: 1950,
      },
      shimmer: {
        inst: 'celesta',
        overdriveInst: 'bell',
        octave: 5,
        articulation: 'arp',
        vol: 0.86,
        space: 'hall',
        baseLpHz: 2400,
      },
      funk: {
        inst: 'pluck',
        overdriveInst: 'vibes',
        octave: 4,
        articulation: 'staccato',
        vol: 0.8,
        space: 'echo',
        baseLpHz: 1850,
        accentDrum: 'shaker',
      },
      pad: {
        inst: 'junoPad',
        overdriveInst: 'choir',
        octave: 4,
        articulation: 'legato',
        vol: 0.84,
        space: 'hall',
        baseLpHz: 1600,
      },
      trick: {
        inst: 'flute',
        overdriveInst: 'glass',
        octave: 5,
        articulation: 'legato',
        vol: 0.82,
        space: 'echo',
        baseLpHz: 2100,
      },
    },
    soloVoiceA: {
      name: 'Velvet Sunset Glide',
      inst: 'cosmicLead',
      octave: 4,
      vol: 0.9,
      space: 'echo',
      glideSec: 0.11,
      lpHz: 2500,
      phrases: [
        '9---7-4-2---0---',
        '4-7-9---7-4-2-0.',
        '7---b-9-7---4---',
        '0-4-7-9-b---9-7.',
      ],
      climaxPhrase: '7-9-b---d-b-9-7-',
    },
    soloVoiceB: {
      name: 'Horizon Warm Brass',
      inst: 'retroBrass',
      octave: 4,
      vol: 0.84,
      space: 'hall',
      glideSec: 0.08,
      lpHz: 2300,
      phrases: [
        '0---4---7---4---',
        '2---4-7-9---7---',
        '4---7-9-b---7---',
        '7---4-2-4---7---',
      ],
      climaxPhrase: '4-7-9---b-9-7---',
    },
    sfxPalette: {
      tapInst: 'arpPluck',
      tapDrum: 'brushSnare',
      chordInst: 'junoPad',
      bellInst: 'vibes',
      sparkleInst: 'celesta',
      stabInst: 'retroBrass',
      swellInst: 'junoPad',
      tapLpHz: 2100,
      matchLpHz: 2900,
      cueLpHz: 3200,
      tapOctave: 4,
      chimeOctave: 4,
      // Strict zero-6th hexatonic consonant palette matching Cloudline Drift's warm E Dorian voicings
      safeDegrees: [0, 2, 4, 6, 7, 9, 11],
    },
  },

  // ── 3. Redline Interceptor ────────────────────────────────────────────────
  // 70% Highway Violence (Quixotic) + 30% Shared Playlist DNA
  // 126 BPM · D Minor (Aeolian) · Midnight turbo outrun chase, machine-gun 16th
  // saw -> fuzz bass, Simmons toms, OB-Xa brass & harmonized 80s twin-lead shred.
  'redline-interceptor': {
    meta: SONG_CATALOG['redline-interceptor'],
    key: 2,
    tuningCents: 0,
    sidechainDepth: 0.68,
    sidechainReleaseSec: 0.16,
    filterHz: {
      overworld: 660,
      intro: 1650,
      battle: 4400,
      overdrive: 6800,
    },
    // Section A: | Dm5/9 | Dm7 | Dm9 | Dm11 | Csus2 | Cadd9 | Gm7 | Am7 |
    // Section B: | Bbmaj7 | Bbmaj9 | Fadd9 | Fmaj9 | Csus2 | Cadd9 | Dm9 | Am7 |
    chords: [0, 0, 0, 0, 6, 6, 3, 4, 5, 5, 2, 2, 6, 6, 0, 4],
    voicings: [
      [0, 4, 7, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 3, 4, 7],
      [0, 1, 4, 7],
      [0, 2, 4, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 8],
      [0, 2, 4, 6, 8],
      [0, 1, 4, 8],
      [0, 2, 4, 7, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
    ],
    padInst: 'junoPad',
    chorusInst: 'retroBrass',
    arpInst: 'arpPluck',
    bassInstA: 'synthBass',
    bassInstB: 'fuzzBass',
    bassOctave: 2,
    bassPatterns: {
      overworld: 'R---............',
      intro: 'R.R.R.8.R.R.7.R.',
      battleA: 'RR8RRR8RRR8RR78R',
      battleB: 'RR8R5R8RRR8R78R8',
    },
    drumPatterns: {
      overworldKick: 'k...............',
      overworldLightSnare: '....b.......b...',
      intro: 'k.hh..h.k.hhs.ho',
      battleA: 'khohKhohkhohKhoh',
      battleB: 'khohChohkhohChoh',
    },
    transitionStyle: 'simmonsTom',
    signatureHook: 'outrunBrass',
    weaponStyles: {
      heavy: {
        inst: 'retroBrass',
        overdriveInst: 'brassStab',
        octave: 3,
        articulation: 'stab',
        vol: 0.94,
        space: 'hall',
        baseLpHz: 2200,
        accentDrum: 'synthTom',
      },
      kinetic: {
        inst: 'arpPluck',
        overdriveInst: 'shredLead',
        octave: 4,
        articulation: 'arp',
        vol: 0.88,
        space: 'echo',
        baseLpHz: 2700,
        accentDrum: 'crash',
      },
      shimmer: {
        inst: 'bell',
        overdriveInst: 'arpPluck',
        octave: 5,
        articulation: 'arp',
        vol: 0.82,
        space: 'echo',
        baseLpHz: 3100,
      },
      funk: {
        inst: 'saw',
        overdriveInst: 'retroBrass',
        octave: 4,
        articulation: 'staccato',
        vol: 0.86,
        space: 'room',
        baseLpHz: 2500,
        accentDrum: 'clap',
      },
      pad: {
        inst: 'strings',
        overdriveInst: 'junoPad',
        octave: 4,
        articulation: 'legato',
        vol: 0.82,
        space: 'hall',
        baseLpHz: 2000,
      },
      trick: {
        inst: 'shredLead',
        overdriveInst: 'cosmicLead',
        octave: 4,
        articulation: 'staccato',
        vol: 0.86,
        space: 'echo',
        baseLpHz: 2800,
        accentDrum: 'gatedSnare',
      },
    },
    soloVoiceA: {
      name: 'Turbo 80s Shred Guitar',
      inst: 'shredLead',
      octave: 4,
      vol: 0.95,
      space: 'echo',
      glideSec: 0.04,
      lpHz: 5200,
      phrases: [
        '02467---97647-4.',
        '79b-b9764679b---',
        'b.97642024679---',
        '4679b-d-b979b-e.',
      ],
      climaxPhrase: '79bd-b979bd-e---',
    },
    soloVoiceB: {
      name: 'Outrun Horizon Twin-Lead',
      inst: 'cosmicLead',
      octave: 4,
      vol: 0.92,
      space: 'echo',
      glideSec: 0.065,
      lpHz: 4200,
      phrases: [
        '7---9-b-7---4---',
        '4-6-7---9-b-d---',
        '9---7-4-6-7-9---',
        'b-9-7-6-7-9-b---',
      ],
      climaxPhrase: '79bd-b979bd-e---',
    },
    sfxPalette: {
      tapInst: 'arpPluck',
      tapDrum: 'tick',
      chordInst: 'arpPluck',
      bellInst: 'cosmicLead',
      sparkleInst: 'cosmicLead',
      stabInst: 'retroBrass',
      swellInst: 'junoPad',
      impactAccentDrum: 'synthTom',
      tapLpHz: 3600,
      matchLpHz: 5200,
      cueLpHz: 5400,
      tapOctave: 5,
      chimeOctave: 5,
      safeDegrees: [0, 2, 4, 6, 7, 9, 11],
    },
  },

  // ── 4. Sunset Boulevard ───────────────────────────────────────────────────
  // 70% Palms (Quixotic) + 30% Shared Playlist DNA
  // 106 BPM · A Minor (Aeolian) · Miami synth-funk boogie, deep 0.70 sidechain
  // bounce, slap/octave FM bass, Nile Rodgers funk guitar chops & vocal chops.
  'sunset-boulevard': {
    meta: SONG_CATALOG['sunset-boulevard'],
    key: 9,
    tuningCents: 0,
    sidechainDepth: 0.7,
    sidechainReleaseSec: 0.21,
    filterHz: {
      overworld: 720,
      intro: 1600,
      battle: 3600,
      overdrive: 5400,
    },
    // Section A: | Am9 | Am7 | Dm7 | Dm9 | Fmaj7 | Gadd9 | Am9 | Em7 |
    // Section B: | Fmaj9 | Fmaj7 | Gadd9 | G6/9 | Am9 | Dm9 | Fmaj9 | G9sus4 |
    chords: [0, 0, 3, 3, 5, 6, 0, 4, 5, 5, 6, 6, 0, 3, 5, 6],
    voicings: [
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 8],
      [0, 2, 4, 5, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 3, 4, 6, 8],
    ],
    padInst: 'junoPad',
    chorusInst: 'retroBrass',
    arpInst: 'funkGuitar',
    bassInstA: 'fmBass',
    bassInstB: 'fmBass',
    bassOctave: 2,
    bassPatterns: {
      overworld: 'R-------R...5...',
      intro: 'R.R.R.8.R.R.5.7.',
      battleA: 'R..R8.R.R.7.5.8.',
      battleB: 'R.8R.7R.R8.75.8.',
    },
    drumPatterns: {
      overworldKick: 'k...............',
      overworldLightSnare: '....b.......b...',
      intro: 'k.h.c.h.k.h.c.ho',
      battleA: 'k.h.K.h.k.h.K.oh',
      battleB: 'k.hhC.h.k.hhC.oh',
    },
    transitionStyle: 'funkTom',
    signatureHook: 'vocalChop',
    weaponStyles: {
      heavy: {
        inst: 'retroBrass',
        overdriveInst: 'brassStab',
        octave: 3,
        articulation: 'stab',
        vol: 0.9,
        space: 'hall',
        baseLpHz: 2100,
        accentDrum: 'clap',
      },
      kinetic: {
        inst: 'funkGuitar',
        overdriveInst: 'clav',
        octave: 4,
        articulation: 'staccato',
        vol: 0.88,
        space: 'room',
        baseLpHz: 2800,
        accentDrum: 'shaker',
      },
      shimmer: {
        inst: 'vibes',
        overdriveInst: 'celesta',
        octave: 5,
        articulation: 'arp',
        vol: 0.82,
        space: 'hall',
        baseLpHz: 2600,
      },
      funk: {
        inst: 'vocalChop',
        overdriveInst: 'funkGuitar',
        octave: 4,
        articulation: 'staccato',
        vol: 0.9,
        space: 'hall',
        baseLpHz: 2500,
        accentDrum: 'synthTom',
      },
      pad: {
        inst: 'junoPad',
        overdriveInst: 'retroBrass',
        octave: 4,
        articulation: 'legato',
        vol: 0.82,
        space: 'hall',
        baseLpHz: 1900,
      },
      trick: {
        inst: 'clav',
        overdriveInst: 'vocalChop',
        octave: 4,
        articulation: 'staccato',
        vol: 0.86,
        space: 'echo',
        baseLpHz: 2700,
        accentDrum: 'rim',
      },
    },
    soloVoiceA: {
      name: 'Ocean Drive Sunset Lead',
      inst: 'cosmicLead',
      octave: 4,
      vol: 0.92,
      space: 'echo',
      glideSec: 0.085,
      lpHz: 3400,
      phrases: [
        '4-7-9---7-6-4---',
        '0.24-7--6-4-2-0.',
        '7---9-b-9-7-6-4.',
        '2-4-6-7-9---7---',
      ],
      climaxPhrase: '7-9-b---9-7-9-b-',
    },
    soloVoiceB: {
      name: 'Miami Boogie Funk Guitar',
      inst: 'funkGuitar',
      octave: 4,
      vol: 0.9,
      space: 'room',
      glideSec: 0.02,
      lpHz: 3800,
      phrases: [
        '0.02.4.6.7.64.2.',
        '4.67.9.76.42.0.2',
        '7.7.64.20.24.67.',
        '024.679.7.6.4.7.',
      ],
      climaxPhrase: '7.9.b-976.7.9-b.',
    },
    sfxPalette: {
      tapInst: 'funkGuitar',
      tapDrum: 'hat',
      chordInst: 'funkGuitar',
      bellInst: 'vibes',
      sparkleInst: 'vocalChop',
      stabInst: 'retroBrass',
      swellInst: 'junoPad',
      impactAccentDrum: 'clap',
      tapLpHz: 3400,
      matchLpHz: 4400,
      cueLpHz: 4600,
      tapOctave: 4,
      chimeOctave: 4,
      safeDegrees: [0, 2, 3, 4, 6, 7, 9],
    },
  },

  // ── 5. Orbital Drift ──────────────────────────────────────────────────────
  // 70% Intelestellar (Voyager) + 30% Shared Playlist DNA
  // 102 BPM · C Dorian (-8c tape warmth) · Zero-G spacewave, plush velvety sub
  // cushion, sparkling 16th starlight arps, air-pocket drops & binary starlight duel.
  'orbital-drift': {
    meta: SONG_CATALOG['orbital-drift'],
    key: 0,
    tuningCents: -8,
    sidechainDepth: 0.48,
    sidechainReleaseSec: 0.28,
    filterHz: {
      overworld: 520,
      intro: 1050,
      battle: 2150,
      overdrive: 3200,
    },
    // Section A: | Cm9 | Cm11 | Ebmaj9 | Ebmaj7 | F9sus4 | Fadd9 | Bbmaj9 | Gm9 |
    // Section B: | Ebmaj9 | Ebmaj7 | Fadd9 | F9sus4 | Cm9 | Bbmaj9 | Ebmaj9 | F9sus4 |
    chords: [0, 0, 2, 2, 3, 3, 6, 4, 2, 2, 3, 3, 0, 6, 2, 3],
    voicings: [
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 10],
      [0, 2, 4, 6, 8],
      [0, 4, 6, 8, 9],
      [0, 3, 4, 6, 8],
      [0, 2, 4, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6],
      [0, 2, 4, 8],
      [0, 3, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 2, 4, 6, 8],
      [0, 3, 4, 6, 8],
    ],
    padInst: 'junoPad',
    chorusInst: 'choir',
    arpInst: 'arpPluck',
    bassInstA: 'synthBass',
    bassInstB: 'synthBass',
    bassOctave: 2,
    bassPatterns: {
      overworld: 'R-----------5---',
      intro: 'R.R.R.R.R.R.5.8.',
      battleA: 'R.R.R.5.R.R.7.8.',
      battleB: 'R.R.5.8.R.R.7.5.',
    },
    drumPatterns: {
      overworldKick: 'k...............',
      overworldLightSnare: '....b.......b...',
      intro: 'k..hb.h.k..hb.ho',
      battleA: 'k.h.K.h.k.h.K.oh',
      battleB: 'k.hhK.h.k.hhK.oh',
    },
    transitionStyle: 'zeroGPhaser',
    signatureHook: 'cosmicArp',
    weaponStyles: {
      heavy: {
        inst: 'junoPad',
        overdriveInst: 'retroBrass',
        octave: 3,
        articulation: 'legato',
        vol: 0.84,
        space: 'hall',
        baseLpHz: 1450,
      },
      kinetic: {
        inst: 'arpPluck',
        overdriveInst: 'celesta',
        octave: 4,
        articulation: 'arp',
        vol: 0.86,
        space: 'echo',
        baseLpHz: 1950,
      },
      shimmer: {
        inst: 'bell',
        overdriveInst: 'glass',
        octave: 5,
        articulation: 'arp',
        vol: 0.86,
        space: 'hall',
        baseLpHz: 2350,
      },
      funk: {
        inst: 'vibes',
        overdriveInst: 'arpPluck',
        octave: 4,
        articulation: 'staccato',
        vol: 0.8,
        space: 'echo',
        baseLpHz: 1850,
      },
      pad: {
        inst: 'choir',
        overdriveInst: 'junoPad',
        octave: 4,
        articulation: 'legato',
        vol: 0.86,
        space: 'hall',
        baseLpHz: 1500,
      },
      trick: {
        inst: 'harp',
        overdriveInst: 'bell',
        octave: 5,
        articulation: 'arp',
        vol: 0.84,
        space: 'echo',
        baseLpHz: 2100,
      },
    },
    soloVoiceA: {
      name: 'Stratosphere Singing Lead',
      inst: 'cosmicLead',
      octave: 4,
      vol: 0.9,
      space: 'echo',
      glideSec: 0.12,
      lpHz: 2300,
      phrases: [
        '4---7---9---7---',
        '7-9-b---9-7-4---',
        '2---4-7-9---b---',
        'b---9-7-4---2-0.',
      ],
      climaxPhrase: '7---b---d-b-9-e-',
    },
    soloVoiceB: {
      name: 'Crystalline Starlight Cascade',
      inst: 'arpPluck',
      octave: 5,
      vol: 0.84,
      space: 'echo',
      glideSec: 0.03,
      lpHz: 2900,
      phrases: [
        '0.2.4.7.9.7.4.2.',
        '7.4.2.0.4.7.9.b.',
        '4.7.9.b.9.7.4.7.',
        'b.9.7.4.2.4.7---',
      ],
      climaxPhrase: '02479.7.479bd---',
    },
    sfxPalette: {
      tapInst: 'glass',
      tapDrum: 'brushSnare',
      chordInst: 'junoPad',
      bellInst: 'arpPluck',
      sparkleInst: 'glass',
      stabInst: 'junoPad',
      swellInst: 'cosmicLead',
      tapLpHz: 2200,
      matchLpHz: 2800,
      cueLpHz: 3000,
      tapOctave: 4,
      chimeOctave: 4,
      safeDegrees: [0, 2, 4, 6, 7, 9, 11],
    },
  },
};

/** Resolve the active bar's chord voicing intervals for a Synthwave SongPack. */
export const songChordVoicing = (pack: SongPack, bar: number): readonly number[] => {
  const len = pack.voicings.length || 16;
  const idx = ((bar % len) + len) % len;
  return pack.voicings[idx] ?? [0, 2, 4, 6];
};

/** Pick a consonant combo-ladder scale degree from the song's `sfxPalette.safeDegrees` across octaves. */
export const songSafeLadderDegree = (pack: SongPack, rung: number): number => {
  const safe = pack.sfxPalette.safeDegrees;
  const n = Math.max(1, safe.length);
  const clamped = Math.max(0, Math.floor(rung));
  const oct = Math.floor(clamped / n);
  return (safe[clamped % n] ?? 0) + oct * 7;
};

/**
 * Remap classic folk/chiptune SFX cue instruments into the active Synthwave song's
 * bespoke `sfxPalette` so card taps, matches, coins, heals, parries, and level-ups
 * feel native to whichever song is playing (while Classic stays 100% untouched).
 */
export const adaptCueInstrument = (inst: InstrumentId, pack: SongPack): InstrumentId => {
  const pal = pack.sfxPalette;
  switch (inst) {
    case 'kalimba':
    case 'pluck':
    case 'pizz':
    case 'toy':
      return pal.tapInst;
    case 'harp':
    case 'marimba':
    case 'steel':
    case 'banjo':
      return pal.chordInst;
    case 'bell':
    case 'chip':
    case 'chipSoft':
    case 'saw':
      return pal.bellInst;
    case 'glock':
    case 'musicbox':
      return pal.sparkleInst;
    case 'brass':
    case 'brassStab':
    case 'horn':
      return pal.stabInst;
    case 'strings':
    case 'choir':
      return pal.swellInst;
    default:
      return inst;
  }
};

export const getSongPack = (id: SongId): SongPack | null =>
  isSynthwaveSong(id) ? SONG_PACKS[id] : null;
