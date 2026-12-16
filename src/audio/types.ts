/**
 * Pure leaf type definitions for TrioEvo' audio subsystem (zero imports).
 */

export type AmbienceBiome =
  | 'meadow' | 'woods' | 'camp' | 'canyon' | 'peaks' | 'summit' | 'boss' | 'title' | 'story' | 'map';

export type AmbienceKind = 'meadowAir' | 'woodlandBreeze' | 'campfire' | 'mountainWind';

export type CueName =
  | 'heal' | 'hurt' | 'mistake' | 'coins' | 'levelUp' | 'foeDefeated' | 'wave' | 'foeRegen'
  | 'foeMove' | 'foeDud' | 'foeHide' | 'foeFuse' | 'foeShuffle' | 'foeSteal' | 'foeGrowl'
  | 'fire' | 'hint' | 'toll' | 'timeGain' | 'nineLives' | 'hotStreak' | 'bigHit' | 'grudge' | 'shield' | 'patience'
  | 'freeze' | 'redeal' | 'scoop' | 'twinkle' | 'fetch' | 'phew' | 'ding' | 'blast' | 'laser' | 'ricochet'
  | 'doubled' | 'armed' | 'charged' | 'warDrum' | 'clarity' | 'clarityEnd' | 'pinata' | 'pinataBreak' | 'link' | 'linkBurst' | 'linksSnapped'
  | 'purity' | 'rainbow' | 'boonGain' | 'catalyst' | 'evoAlmost' | 'evoProgress' | 'evoCharge' | 'evoEnd'
  | 'trapSet' | 'trapDefused' | 'trapSprung' | 'burn' | 'overkill'
  | 'streakLost' | 'sour' | 'reelStop' | 'register' | 'reelSpin' | 'star' | 'starSwoosh' | 'rankSeal' | 'coinRoll' | 'weaponGet' | 'tap' | 'back'
  | 'parryWarn' | 'parry' | 'perfectParry' | 'foeStrike' | 'multStep' | 'multSlam' | 'killCamRiser' | 'killCamShatter' | 'slowMoDefeat' | 'storyClimax'
  | 'keyFound' | 'friendRescued' | 'cardReveal';

export type Duty = 0.125 | 0.25 | 0.5 | 0.75;
export type Voice = 'pulse1' | 'pulse2' | 'wave' | 'noise';
export type Bus = 'music' | 'sfx';
export type Space = 'dry' | 'room' | 'sfxRoom' | 'hall' | 'echo';
/** SFX priority hierarchy: S (KO/parry/hurt) > A (hits/parry/blast) > B (stings/coins) > C (UI taps). */
export type SfxTier = 'S' | 'A' | 'B' | 'C';
/** Voice-stealing priority: 0 = soft/Tier C, 1 = music/Tier B, 2 = Tier A, 3 = Tier S. */
export type VoicePriority = 0 | 1 | 2 | 3;
export type MonitorMode = 'flat' | 'phone' | 'lowVol';

export interface Patch {
  osc: 'sine' | 'triangle' | 'sawtooth' | 'square' | 'pulse' | 'wave';
  duty?: Duty;
  detune?: number;
  partials?: [number, number][];
  fm?: { ratio: number; index: number; decay: number };
  a: number;
  d: number;
  s: number;
  r: number;
  lp?: { hz: number; track?: boolean; env?: number; decay?: number; q?: number };
  vibrato?: number;
  vol: number;
  space?: Space;
}

export type FighterVoiceId =
  | 'Orange Tabby' | 'Sly Fox' | 'Panda' | 'Emperor Penguin' | 'Corgi'
  | 'Axolotl' | 'Cairn Turtle' | 'Ember Tiger' | 'Plump Pig' | 'Bandit Raccoon'
  | 'Crafty Platypus' | 'Chill Capybara' | 'Sleepy Sloth' | 'March Hare' | 'Monkey';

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

export type SongId =
  | 'classic' | 'velvet-guillotine' | 'cloudline-drift' | 'redline-interceptor' | 'sunset-boulevard' | 'orbital-drift';

export type BattlePhase = 'overworld' | 'intro' | 'battle';
export type ModeName = 'lydian' | 'ionian' | 'mixolydian' | 'dorian' | 'aeolian';
export type WeaponRoleFamily = 'heavy' | 'kinetic' | 'shimmer' | 'funk' | 'pad' | 'trick';
export type ArrangementStyle = 'battle' | 'map' | 'title' | 'story' | 'camp';
export type EvolutionGroove = 'fourFloor' | 'gallop' | 'breakbeat' | 'march';
export type EvolutionVariantIndex = 0 | 1 | 2;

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

export interface SongWeaponStyle {
  inst: InstrumentId;
  overdriveInst: InstrumentId;
  octave: number;
  articulation: 'staccato' | 'arp' | 'legato' | 'stab';
  vol: number;
  space: Space;
  baseLpHz: number;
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
  phrases: readonly [string, string, string, string];
  climaxPhrase: string;
}

export interface SongSfxPalette {
  tapInst: InstrumentId;
  tapDrum: DrumId;
  chordInst: InstrumentId;
  bellInst: InstrumentId;
  sparkleInst: InstrumentId;
  stabInst: InstrumentId;
  swellInst: InstrumentId;
  impactAccentDrum?: DrumId;
  tapLpHz: number;
  matchLpHz: number;
  cueLpHz: number;
  tapOctave: number;
  chimeOctave: number;
  safeDegrees: readonly number[];
}

export interface SongPack {
  meta: SongMetadata;
  key: number;
  tuningCents: number;
  sidechainDepth: number;
  sidechainReleaseSec: number;
  filterHz: { overworld: number; intro: number; battle: number; overdrive: number };
  chords: readonly number[];
  voicings: readonly (readonly number[])[];
  padInst: InstrumentId;
  chorusInst: InstrumentId;
  arpInst: InstrumentId;
  bassInstA: InstrumentId;
  bassInstB: InstrumentId;
  bassOctave: number;
  bassPatterns: { overworld: string; intro: string; battleA: string; battleB: string };
  drumPatterns: { overworldKick: string; overworldLightSnare: string; intro: string; battleA: string; battleB: string };
  transitionStyle: 'tomAndStutter' | 'blipCascade' | 'simmonsTom' | 'funkTom' | 'zeroGPhaser';
  signatureHook: 'horrorOrgan' | 'starlightBlip' | 'outrunBrass' | 'vocalChop' | 'cosmicArp';
  weaponStyles: Record<WeaponRoleFamily, SongWeaponStyle>;
  soloVoiceA: SongSoloVoice;
  soloVoiceB: SongSoloVoice;
  sfxPalette: SongSfxPalette;
}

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

export interface WeaponVoice {
  inst: InstrumentId;
  riff: string;
  octave: number;
  beat?: string;
  drum?: DrumId;
  drum2?: DrumId;
  pan: number;
  why: string;
}
