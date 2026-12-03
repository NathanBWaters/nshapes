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
  | 'keyFound' | 'friendRescued';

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
  | 'Cinder Drake'
  | 'Prism Frog'
  | 'Bandit Raccoon'
  | 'Mimic Octopus'
  | 'Storm Jellyfish'
  | 'Snap Viper'
  | 'March Hare';

export type FighterCallKind = 'cheer' | 'hurt' | 'signature';

export type InstrumentId =
  | 'chip' | 'chipSoft' | 'bell' | 'glock' | 'celesta' | 'musicbox' | 'kalimba' | 'marimba' | 'vibes' | 'steel'
  | 'pluck' | 'harp' | 'pizz' | 'banjo' | 'clav' | 'brass' | 'brassStab' | 'horn' | 'strings' | 'choir' | 'organ'
  | 'glass' | 'flute' | 'whistle' | 'accordion' | 'saw' | 'theremin' | 'sub' | 'toy';

export type DrumId =
  | 'kick' | 'snare' | 'hat' | 'openHat' | 'clap' | 'shaker' | 'tamb' | 'cowbell' | 'woodblock' | 'woodblockLo'
  | 'rim' | 'sleigh' | 'tick' | 'crash' | 'ride' | 'timpani' | 'taiko' | 'tom' | 'crackle' | 'thud' | 'chain' | 'anvil'
  | 'impactCrack' | 'impactPunch';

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
