/**
 * Pure leaf type definitions for NShapes' audio subsystem.
 * Zero imports so audio/config, audio/defaults, audio/voices, and weapon schemas
 * can reference shared audio contracts without circular dependencies.
 */

export type AmbienceBiome =
  | 'meadow'
  | 'woods'
  | 'camp'
  | 'canyon'
  | 'peaks'
  | 'summit'
  | 'boss'
  | 'title'
  | 'story'
  | 'map';

export type AmbienceKind = 'meadowAir' | 'woodlandBreeze' | 'campfire' | 'mountainWind';

export type CueName =
  | 'heal' | 'hurt' | 'mistake' | 'graceSave' | 'coins' | 'levelUp' | 'foeDefeated' | 'wave' | 'foeRegen'
  | 'foeMove' | 'foeDud' | 'foeHide' | 'foeFuse' | 'foeShuffle' | 'foeSteal' | 'foeGrowl'
  | 'fire' | 'hint' | 'toll' | 'timeGain' | 'nineLives' | 'hotStreak' | 'bigHit' | 'grudge' | 'shield' | 'patience'
  | 'freeze' | 'redeal' | 'scoop' | 'twinkle' | 'fetch' | 'phew' | 'ding' | 'blast' | 'laser' | 'ricochet'
  | 'doubled' | 'armed' | 'charged' | 'warDrum' | 'clarity' | 'clarityEnd' | 'pinata' | 'pinataBreak' | 'link'
  | 'purity' | 'rainbow' | 'boonGain' | 'catalyst' | 'evoAlmost' | 'evoProgress' | 'evoCharge' | 'evoEnd'
  | 'trapSet' | 'trapDefused' | 'trapSprung' | 'burn' | 'overkill'
  | 'streakLost' | 'sour' | 'reelStop' | 'register' | 'reelSpin' | 'star' | 'starSwoosh' | 'rankSeal' | 'coinRoll' | 'weaponGet' | 'tap' | 'back'
  | 'parryWarn' | 'parry' | 'perfectParry' | 'foeStrike' | 'multStep' | 'multSlam' | 'killCamRiser' | 'killCamShatter' | 'slowMoDefeat' | 'storyClimax'
  | 'keyFound' | 'friendRescued' | 'cardReveal';

export type Duty = 0.125 | 0.25 | 0.5 | 0.75;
export type Voice = 'pulse1' | 'pulse2' | 'wave' | 'noise';
export type Bus = 'music' | 'sfx';
/** How much room a sound sits in: dry, a small room, a tight 0.35 s SFX room, a hall, or a tempo echo. */
export type Space = 'dry' | 'room' | 'sfxRoom' | 'hall' | 'echo';
/** SFX priority hierarchy: S (KO/parry/hurt) > A (hits/parry/blast) > B (stings/coins) > C (UI taps). */
export type SfxTier = 'S' | 'A' | 'B' | 'C';
/** Voice-stealing priority: 0 = soft/Tier C, 1 = music/Tier B, 2 = Tier A, 3 = Tier S. */
export type VoicePriority = 0 | 1 | 2 | 3;
/** Audition-only studio monitor mode: production always runs 'flat'. */
export type MonitorMode = 'flat' | 'phone' | 'lowVol';

export interface Patch {
  osc: 'sine' | 'triangle' | 'sawtooth' | 'square' | 'pulse' | 'wave';
  duty?: Duty;
  /** A second oscillator this many cents away (chorus / unison). */
  detune?: number;
  /** Extra sine partials: [frequency ratio, gain]. */
  partials?: [number, number][];
  /** FM bell tone: modulator ratio, depth (× carrier frequency) and how fast the depth fades (s). */
  fm?: { ratio: number; index: number; decay: number };
  /** Attack (s), decay (s), sustain (0..1) and release (s). Sustain 0 = plucked note whose decay honors `min(p.d, o.dur)`. */
  a: number;
  d: number;
  s: number;
  r: number;
  /** Low-pass: cutoff in Hz, or in multiples of the note with `track`; `env` opens it by that factor on the attack. */
  lp?: { hz: number; track?: boolean; env?: number; decay?: number; q?: number };
  vibrato?: number;
  vol: number;
  space?: Space;
}

export type FighterVoiceId =
  | 'Orange Tabby'
  | 'Sly Fox'
  | 'Panda'
  | 'Emperor Penguin'
  | 'Corgi'
  | 'Axolotl'
  | 'Cairn Turtle'
  | 'Ember Tiger'
  | 'Plump Pig'
  | 'Bandit Raccoon'
  | 'Crafty Platypus'
  | 'Chill Capybara'
  | 'Sleepy Sloth'
  | 'March Hare'
  | 'Monkey';

export type FighterCallKind = 'cheer' | 'hurt' | 'signature';

export type InstrumentId =
  | 'chip' | 'chipSoft' | 'bell' | 'glock' | 'celesta' | 'musicbox' | 'kalimba' | 'marimba' | 'vibes' | 'steel'
  | 'pluck' | 'harp' | 'pizz' | 'banjo' | 'clav' | 'brass' | 'brassStab' | 'horn' | 'strings' | 'choir' | 'organ'
  | 'glass' | 'flute' | 'whistle' | 'accordion' | 'saw' | 'theremin' | 'sub' | 'toy'
  | 'junoPad' | 'synthBass' | 'fmBass' | 'fuzzBass' | 'retroBrass' | 'funkGuitar' | 'vocalChop' | 'cosmicLead' | 'shredLead' | 'arpPluck';

export type DrumId =
  | 'kick' | 'snare' | 'hat' | 'openHat' | 'clap' | 'shaker' | 'tamb' | 'cowbell' | 'woodblock' | 'woodblockLo'
  | 'rim' | 'sleigh' | 'tick' | 'crash' | 'ride' | 'timpani' | 'taiko' | 'tom' | 'crackle' | 'thud' | 'chain' | 'anvil'
  | 'impactCrack' | 'impactPunch'
  | 'synthKick' | 'gatedSnare' | 'synthTom' | 'brushSnare';

/** Selectable soundtrack IDs: frozen 'classic' chiptune score + 5 playlist-inspired synthwave systems. */
export type SongId =
  | 'classic'
  | 'velvet-guillotine'
  | 'cloudline-drift'
  | 'redline-interceptor'
  | 'sunset-boulevard'
  | 'orbital-drift';

/** 3-stage percussion & groove escalation: overworld (gentle Beats 2 & 4 bass/pulse), intro (Beats 1 & 3), battle (4-on-floor). */
export type BattlePhase = 'overworld' | 'intro' | 'battle';

export interface SongMetadata {
  id: SongId;
  title: string;
  tagline: string;
  inspiredBy: string;
  genre: string;
  bpm: number;
  keyLabel: string;
  mode: ModeName;
  accentHex: string;
  isClassic?: boolean;
}

export type WeaponRoleFamily = 'heavy' | 'kinetic' | 'shimmer' | 'funk' | 'pad' | 'trick';

export interface SongWeaponStyle {
  /** Primary synth instrument used for this weapon family inside this specific song. */
  inst: InstrumentId;
  /** Optional harmony / overdrive layer instrument unlocked at Lv 3–4+. */
  overdriveInst: InstrumentId;
  /** Preferred octave shift relative to chord root (e.g. 4 or 5). */
  octave: number;
  /** Rhythmic articulation feel ('staccato' | 'arp' | 'legato' | 'stab'). */
  articulation: 'staccato' | 'arp' | 'legato' | 'stab';
  /** Base volume scale for riffs in this song. */
  vol: number;
  /** Space send ('dry' | 'room' | 'hall' | 'echo'). */
  space: Space;
  /** Low-pass warmth floor (Hz) scaled upward as weapon performance climbs Lv 1 -> Lv 4. */
  baseLpHz: number;
  /** Extra percussive accent drum fired at Lv 3+ (optional). */
  accentDrum?: DrumId;
}

export interface SongSoloVoice {
  name: string;
  inst: InstrumentId;
  octave: number;
  vol: number;
  space: Space;
  glideSec: number;
  lpHz: number;
  /** 4 curated 16-step scale-degree solo phrases (tokens: digits/signed steps, '-' hold, '.' rest). */
  phrases: readonly [string, string, string, string];
  /** High-energy 16-step climax phrase used during twin-lead convergence bars. */
  climaxPhrase: string;
}

export interface SongSfxPalette {
  /** Tactile card tap / menu click instrument matching this song's sonic world. */
  tapInst: InstrumentId;
  /** Subtle percussive click drum paired with card tap. */
  tapDrum: DrumId;
  /** Warm chord-bloom instrument played when a Set matches (replaces folk harp). */
  chordInst: InstrumentId;
  /** Combo ladder chime instrument played on Set match (replaces bright bell). */
  bellInst: InstrumentId;
  /** High-combo / Rainbow / coin sparkle instrument (replaces piercing glock). */
  sparkleInst: InstrumentId;
  /** Heavy Tier 1–3 impact stab instrument (replaces classic brassStab). */
  stabInst: InstrumentId;
  /** Tier 3 MEGA swell pad instrument (replaces orchestral strings). */
  swellInst: InstrumentId;
  /** Optional genre accent drum on heavy Tier 2/3 match slams. */
  impactAccentDrum?: DrumId;
  /** Low-pass warmth ceiling (Hz) for card taps & menu clicks in this song. */
  tapLpHz: number;
  /** Low-pass warmth ceiling (Hz) for Set match payouts in this song. */
  matchLpHz: number;
  /** Low-pass warmth ceiling (Hz) for general combat & UI cues in this song. */
  cueLpHz: number;
  /** Preferred octave for card taps (4 = velvety warm, 5 = crisp sparkle). */
  tapOctave: number;
  /** Preferred octave for combo match chimes (4 = lush mid, 5 = bright synth chime). */
  chimeOctave: number;
  /** Scale degrees guaranteed consonant for combo ladders & chimes in this song (e.g. zero-6th hexatonic on Cloudline Drift). */
  safeDegrees: readonly number[];
}

export interface SongPack {
  meta: SongMetadata;
  /** Root key semitone offset from C (0..11). */
  key: number;
  /** Fine tape/analog tuning offset in cents (e.g. -8 on Orbital Drift). */
  tuningCents: number;
  /** Default sidechain ducking depth (0..0.85) & release seconds on pads/bass per kick. */
  sidechainDepth: number;
  sidechainReleaseSec: number;
  /** Target filter ceilings (Hz) across the 4 dynamic stages. */
  filterHz: {
    overworld: number;
    intro: number;
    battle: number;
    overdrive: number;
  };
  /** 16-bar A–B chord progression (scale degrees 0..6 in `meta.mode`). */
  chords: readonly number[];
  /** Rich chord voicing intervals above each bar's root degree (e.g. [0, 2, 4, 6, 8] for 9th). */
  voicings: readonly (readonly number[])[];
  /** Primary pad & secondary chorus/brass layer instruments. */
  padInst: InstrumentId;
  chorusInst: InstrumentId;
  arpInst: InstrumentId;
  /** Bass instruments for Section A & Section B / overdrive. */
  bassInstA: InstrumentId;
  bassInstB: InstrumentId;
  bassOctave: number;
  /** 16-step bass patterns per phase & section. */
  bassPatterns: {
    overworld: string;
    intro: string;
    battleA: string;
    battleB: string;
  };
  /** 16-step drum patterns per stage (k=synthKick, s=gatedSnare, b=brushSnare, h=hat, o=openHat, c=clap). */
  drumPatterns: {
    overworldKick: string;
    overworldLightSnare: string;
    intro: string;
    battleA: string;
    battleB: string;
  };
  /** Bar-8 / Bar-16 signature transition style matching the track's DNA. */
  transitionStyle: 'tomAndStutter' | 'blipCascade' | 'simmonsTom' | 'funkTom' | 'zeroGPhaser';
  /** Optional signature ear-candy hook (e.g. vocalChop stabs in Sunset Boulevard, starlight arp in Orbital Drift). */
  signatureHook: 'horrorOrgan' | 'starlightBlip' | 'outrunBrass' | 'vocalChop' | 'cosmicArp';
  /** Per-weapon-family sound, rhythmic role, and scaling recipe unique to this song. */
  weaponStyles: Record<WeaponRoleFamily, SongWeaponStyle>;
  /** 2 distinct soloists for 1-Evo Solo (voiceA) and 2-Evo Dueling Solos (voiceA vs voiceB). */
  soloVoiceA: SongSoloVoice;
  soloVoiceB: SongSoloVoice;
  /** Per-song SFX palette keeping card taps, matches, coins & cues harmonically & sonically glued to this track. */
  sfxPalette: SongSfxPalette;
}

export type ArrangementStyle = 'battle' | 'map' | 'title' | 'story' | 'camp';

export interface Arrangement {
  bpm: number;
  leadDuty: Duty;
  leadOctave: number;
  leadVibrato: number;
  leadVol: number;
  bass: string[];
  bassOctave: number;
  drums: string[];
  arp: boolean;
  arpDuty: Duty;
  useB: boolean;
  sectionB: 'calm' | 'battle';
  style: ArrangementStyle;
}

export type ModeName = 'lydian' | 'ionian' | 'mixolydian' | 'dorian' | 'aeolian';

export interface WeaponVoice {
  inst: InstrumentId;
  /** 16 steps of one bar. A digit is scale steps above the chord root, `-` holds it, `.` rests. */
  riff: string;
  /** Octave of the riff's root (4 = around middle C). */
  octave: number;
  /** Drum figure the weapon adds: 16 steps, `x` hits `drum`, `o` hits `drum2`. */
  beat?: string;
  drum?: DrumId;
  drum2?: DrumId;
  /** Stereo pan between left (-1) and right (1). */
  pan: number;
  /** One line explaining why it sounds like this. */
  why: string;
}

export type EvolutionGroove = 'fourFloor' | 'gallop' | 'breakbeat' | 'march';
export type EvolutionVariantIndex = 0 | 1 | 2;
