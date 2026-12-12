/**
 * Canonical factory defaults and schema types for NShapes' unified audio system.
 *
 * Pure data only (zero AudioContext, React, or MMKV side effects) so every
 * audio module can reference types/defaults without circular dependencies,
 * and pasted JSON from the Audio Studio can drop directly in as new defaults.
 */
import { hashOf } from './theory';
import type {
  AmbienceBiome,
  AmbienceKind,
  ArrangementStyle,
  CueName,
  DrumId,
  Duty,
  EvolutionGroove,
  FighterVoiceId,
  InstrumentId,
  ModeName,
  Patch,
  SfxTier,
  SongId,
  SongMetadata,
  Space,
} from './types';

export const SONG_IDS: readonly SongId[] = [
  'cloudline-drift',
  'velvet-guillotine',
  'redline-interceptor',
  'sunset-boulevard',
  'orbital-drift',
  'classic',
];

export const SONG_CATALOG: Record<SongId, SongMetadata> = {
  'velvet-guillotine': {
    id: 'velvet-guillotine',
    title: 'Velvet Guillotine',
    tagline: 'French-electro funk stomp, slap/fuzz bass & slasher-disco drops',
    inspiredBy: '70% Looking For Tracy Tzu (Carpenter Brut) + 30% Playlist',
    genre: 'Darksynth · French Electro',
    bpm: 108,
    keyLabel: 'G Minor',
    mode: 'aeolian',
    accentHex: '#D93B58',
  },
  'cloudline-drift': {
    id: 'cloudline-drift',
    title: 'Cloudline Drift',
    tagline: 'Warm cassette chillsynth, Bar-6 sunset lift & velvety Juno pads',
    inspiredBy: '70% Descend (Emil Rottmayer) + 30% Playlist',
    genre: 'Chillsynth · Dreamwave',
    bpm: 110,
    keyLabel: 'E Minor Hex',
    mode: 'dorian',
    accentHex: '#3B9BD9',
  },
  'redline-interceptor': {
    id: 'redline-interceptor',
    title: 'Redline Interceptor',
    tagline: '126 BPM midnight turbo outrun, 16th saw bass & twin-lead shred',
    inspiredBy: '70% Highway Violence (Quixotic) + 30% Playlist',
    genre: 'Turbo Outrun · Action',
    bpm: 126,
    keyLabel: 'D Minor',
    mode: 'aeolian',
    accentHex: '#F26419',
  },
  'sunset-boulevard': {
    id: 'sunset-boulevard',
    title: 'Sunset Boulevard',
    tagline: 'Miami synth-funk boogie, 9 dB sidechain bounce & formant chops',
    inspiredBy: '70% Palms (Quixotic) + 30% Playlist',
    genre: 'Synth-Funk · Miami Boogie',
    bpm: 106,
    keyLabel: 'A Minor',
    mode: 'aeolian',
    accentHex: '#E85DA8',
  },
  'orbital-drift': {
    id: 'orbital-drift',
    title: 'Orbital Drift',
    tagline: 'Zero-G spacewave, plush sub cushion & sparkling starlight arps',
    inspiredBy: '70% Intelestellar (Voyager) + 30% Playlist',
    genre: 'Spacewave · Cosmic Chill',
    bpm: 102,
    keyLabel: 'C Dorian (-8c)',
    mode: 'dorian',
    accentHex: '#6C63FF',
  },
  classic: {
    id: 'classic',
    title: 'Classic NShapes',
    tagline: 'Original frozen chiptune adventure score & signature motif',
    inspiredBy: 'Original NShapes Chiptune Score (Frozen)',
    genre: 'Classic Chiptune',
    bpm: 118,
    keyLabel: 'C Modal',
    mode: 'ionian',
    accentHex: '#E0A82E',
    isClassic: true,
  },
};

export interface SongOverrideConfig {
  gain: number;
  bpmScale: number;
}

export interface SoundtrackConfig {
  /** Active soundtrack ('classic' = frozen original score, or one of the 5 synthwave systems). */
  activeSong: SongId;
  /** Allow dynamic key/pitch shifts on intense combos & evolutions (default false on new songs). */
  dynamicPitchShift: boolean;
  /** Master scale for kick-triggered sidechain pumping on synthwave pads & bass (0..1.5). */
  sidechainDepth: number;
  /** Light beat-2 & beat-4 brush snare on calm overworld screens alongside beat-2 & beat-4 gentle bass pulse. */
  overworldLightSnare: boolean;
  /** Per-song master gain & tempo overrides. */
  songOverrides: Record<SongId, SongOverrideConfig>;
}

export const AUDIO_CONFIG_SCHEMA_VERSION = 1 as const;

export type LegacySfxName =
  | 'click' | 'deselect' | 'match' | 'invalid' | 'grace' | 'heart' | 'hint' | 'graceGain' | 'coin'
  | 'explosion' | 'laser' | 'ricochet' | 'deal' | 'confirm' | 'back' | 'gameOver'
  | 'hit' | 'rainbow' | 'hurt' | 'levelup' | 'star1' | 'star2' | 'star3' | 'unlock'
  | 'foeDefeated' | 'wave' | 'tick' | 'victory' | 'whoosh' | 'freeze';

export interface VolumesConfig {
  /** Overall output volume (0..1). */
  master: number;
  /** Adaptive soundtrack volume (0..1). */
  music: number;
  /** Combat & UI sound effects volume (0..1). */
  sfx: number;
  /** Low-priority procedural biome ambience volume (0..1). */
  ambience: number;
}

export interface BusesConfig {
  musicBusGain: number;
  sfxBusGain: number;
  ambienceBusGain: number;
  sfxTierGains: Record<SfxTier, number>;
  maxVoices: number;
  maxOscFreqHz: number;
  foldFreqHz: number;
}

export interface MasterBusConfig {
  gain: number;
  hpfHz: number;
  hpfQ: number;
  presenceHz: number;
  presenceQ: number;
  presenceGainDb: number;
  lpfHz: number;
  limiterThreshold: number;
  limiterKnee: number;
  limiterRatio: number;
  limiterAttack: number;
  limiterRelease: number;
  softClipDrive: number;
}

export interface MusicBalanceConfig {
  /** Midrange presence pocket center Hz carved out of musicBus so card & combat SFX cut through. */
  pocketHz: number;
  /** Q factor of the music-bus midrange pocket. */
  pocketQ: number;
  /** Gain in dB of the music-bus midrange pocket (negative carves room for SFX, e.g. -2.5 dB). */
  pocketGainDb: number;
  /** Gentle warmth low-pass cutoff (Hz) applied to raw pulse1/pulse2 music tones (18000 = off). */
  chipLeadLpfHz: number;
  /**
   * 0..1 psychoacoustic register & duty-cycle loudness compensation on pulse1/pulse2 music tones:
   * smoothly trims piercing high-octave (>440 Hz) and narrow-duty (12.5%/25%) pulse waves.
   */
  chipLeadTame: number;
  /**
   * 0..1 dynamic auto-trim applied to pulse1 lead whenever worldColour, counter flute,
   * and/or spotlight weapon riffs stack on top of the melody.
   */
  leadStackDuck: number;
}

export interface SpaceConfig {
  hallSeconds: number;
  hallOutGain: number;
  sfxRoomSeconds: number;
  sfxRoomOutGain: number;
  sfxRoomSendScale: number;
  sfxHallSendScale: number;
  musicEchoFeedback: number;
  musicEchoFilterHz: number;
  /** Number of 16th-note steps for music tempo echo (default 3 = dotted eighth). */
  musicEchoSteps: number;
  musicSends: Record<'dry' | 'room' | 'hall' | 'echo', [number, number]>;
}

export interface DuckingConfig {
  musicDuckScale: number;
  musicDuckReleaseScale: number;
  sfxDuckScale: number;
  sfxDuckReleaseScale: number;
  ambienceDuckScale: number;
}

export interface LayerToggleConfig {
  enabled: boolean;
  gain: number;
}

export type MusicLayerKey =
  | 'lead'
  | 'worldColour'
  | 'counter'
  | 'bass'
  | 'subBass'
  | 'arp'
  | 'pad'
  | 'drums'
  | 'weaponRiffs'
  | 'evolutionLayer';

export interface MusicLayersConfig {
  layers: Record<MusicLayerKey, LayerToggleConfig>;
  riffVol: number;
  riffHeat: number;
  evolutionGrooves: Record<EvolutionGroove, string>;
  loungeDrums: string;
}

export interface DirectorConfig {
  clockShare: number;
  clockSeconds: number;
  racingSeconds: number;
  finisherHp: number;
  idleStartMs: number;
  idleThinMs: number;
  idleQuietMs: number;
  idleLeadFloor: number;
  idleFilterFloorHz: number;
  evolutionFadeMs: number;
  comboTempo: number;
  comboTempoCap: number;
  maxTempo: number;
  idlePatiencePerTrait: number;
  darkLeadArrangements: string[];
}

export type BoardAlertKey = 'bombSoon' | 'fuseHot' | 'potatoSoon' | 'thornSoon' | 'glassLow' | 'cursed';

export interface StatusesConfig {
  heartbeat: LayerToggleConfig;
  lastHeartMuffle: boolean;
  lastHeartDarkMode: boolean;
  clockTick: LayerToggleConfig;
  clockRace: LayerToggleConfig;
  finisherRoll: LayerToggleConfig;
  frozen: LayerToggleConfig;
  idleFade: boolean;
  lounge: boolean;
  pauseMuffle: boolean;
  evolutionLift: boolean;
  alertCap: number;
  alerts: Record<BoardAlertKey, LayerToggleConfig>;
}

export interface ArrangementConfig {
  enabled: boolean;
  bpm: number;
  key: number;
  mode: ModeName;
  worldColour: InstrumentId;
  leadDuty: Duty;
  leadOctave: number;
  leadVibrato: number;
  leadVol: number;
  bass: string;
  bassOctave: number;
  drums: string;
  arp: boolean;
  arpDuty: Duty;
  useB: boolean;
  sectionB: 'calm' | 'battle';
  style: ArrangementStyle;
}

export interface MelodiesConfig {
  introPickup: string;
  theme: string;
  themeB: string;
  themeBattleB: string;
}

export interface WeaponVoiceConfig {
  enabled: boolean;
  riffEnabled: boolean;
  stingEnabled: boolean;
  drumEnabled: boolean;
  gain: number;
  inst: InstrumentId;
  octave: number;
  pan: number;
  riff: string;
  beat: string;
  drum: DrumId | '';
  drum2: DrumId | '';
  why: string;
}

export interface EvolutionOverrideConfig {
  enabled: boolean;
  gain: number;
  lift: number;
  brighten: number;
  groove: EvolutionGroove;
  leadInst: InstrumentId;
  companionInst: InstrumentId;
  fanfare: number[];
}

export interface EvolutionsConfig {
  enabled: boolean;
  fanfareGain: number;
  layerGain: number;
  overrides: Record<string, Partial<EvolutionOverrideConfig>>;
}

export interface PayoutsConfig {
  enabled: boolean;
  tierGains: [number, number, number, number];
  hitSizes: [number, number, number];
  jackpotChain: number;
  maxChain: number;
  soundAfterPictureMs: number;
}

export interface CueConfig {
  enabled: boolean;
  gain: number;
  tier: SfxTier;
  immediate: boolean;
  space: Space | 'default';
  pitchShift: number;
  speedScale: number;
  duckMusicScale: number;
  duckSfxScale: number;
}

export interface FighterVoiceConfig {
  enabled: boolean;
  gain: number;
  pan: number;
  primaryInst: InstrumentId;
  secondary: InstrumentId | DrumId;
}

export interface FightersConfig {
  enabled: boolean;
  cooldownMs: number;
  voices: Record<FighterVoiceId, FighterVoiceConfig>;
}

export interface DrumConfig {
  enabled: boolean;
  gain: number;
  pitchStart: number;
  pitchEnd: number;
  toneDecay: number;
  toneVol: number;
  noiseVol: number;
  noiseDur: number;
  noiseFilter: number;
  noiseSweepTo: number;
  noiseType: 'bandpass' | 'highpass' | 'lowpass';
  noiseShort: boolean;
  fmRatio: number;
  fmIndex: number;
  fmDecay: number;
  space: Space | 'default';
}

export interface DrumsConfig {
  voices: Record<DrumId, DrumConfig>;
  oneShots: {
    riser: LayerToggleConfig;
    downlifter: LayerToggleConfig;
    subDrop: LayerToggleConfig;
  };
}

export interface AmbienceProfileConfig {
  enabled: boolean;
  label: string;
  filterType: BiquadFilterType;
  filterHz: number;
  filterQ: number;
  lfoHz: number;
  lfoDepth: number;
  gain: number;
  crackle: boolean;
  crackleGain: number;
  crackleHz: number;
}

export interface AmbienceConfig {
  enabled: boolean;
  profiles: Record<AmbienceKind, AmbienceProfileConfig>;
  biomeMap: Record<AmbienceBiome, AmbienceKind>;
}

export interface AudioConfig {
  schemaVersion: typeof AUDIO_CONFIG_SCHEMA_VERSION;
  soundtrack: SoundtrackConfig;
  volumes: VolumesConfig;
  buses: BusesConfig;
  master: MasterBusConfig;
  musicBalance: MusicBalanceConfig;
  space: SpaceConfig;
  ducking: DuckingConfig;
  musicLayers: MusicLayersConfig;
  director: DirectorConfig;
  statuses: StatusesConfig;
  arrangements: Record<string, ArrangementConfig>;
  melodies: MelodiesConfig;
  weapons: Record<string, WeaponVoiceConfig>;
  evolutions: EvolutionsConfig;
  payouts: PayoutsConfig;
  cues: Record<CueName, CueConfig>;
  legacySfx: Record<LegacySfxName, LayerToggleConfig>;
  fighters: FightersConfig;
  instruments: Record<InstrumentId, Patch>;
  drums: DrumsConfig;
  ambience: AmbienceConfig;
}

export type AudioConfigSection = Exclude<keyof AudioConfig, 'schemaVersion'>;

const seatOf = (id: string): number => {
  const h = hashOf(id);
  const side = h & 1 ? 1 : -1;
  return Math.round(side * (0.25 + ((h >>> 3) % 5) * 0.1) * 100) / 100;
};

type WeaponSeedRow = [
  inst: InstrumentId,
  octave: number,
  riff: string,
  why: string,
  extra?: { beat?: string; drum?: DrumId; drum2?: DrumId },
];

const WEAPON_SEED_ROWS: Record<string, WeaponSeedRow> = {
  // Damage
  'blast-powder': ['brass', 2, '0.......0..4....', 'Low brass and a kettledrum: every boom lands on the beat.', { beat: 'x.......x..x....', drum: 'timpani' }],
  'rainbow-charm': ['celesta', 5, '0.2.4.7.9.7.4.2.', 'A shimmering celesta arpeggio climbing the full spectrum.'],
  'flint-spark': ['banjo', 4, '..4.7...4.7.9...', 'A flicking banjo over a crackling fire.', { beat: '..x...x...x...x.', drum: 'crackle' }],
  'prismatic-ray': ['saw', 4, '0247....0247....', 'A beam of light sweeping up the chord.'],
  'chaos-shard': ['steel', 5, '7.0.9.2.7.4.0.9.', 'Steel-drum pings that leap about like a ricochet.'],
  'war-drum': ['horn', 2, '0---------------', 'A taiko pattern with a war horn held under it.', { beat: 'x..x..x.x..x.xx.', drum: 'taiko' }],
  'rally-horn': ['horn', 3, '0.4.7---....4.7-', 'A hunting-horn call: charge!'],
  pinata: ['toy', 5, '4.2.4.7.4.2.0...', 'A toy piano and a rattle full of sweets.', { beat: '.x.x.x.x.x.x.x.x', drum: 'shaker' }],
  'amplifier-coil': ['clav', 3, '0.07.0.70.07.4..', 'A funky electric clavinet: plugged in and humming.'],
  // Tricks
  magnet: ['theremin', 4, '4-------2-----0-', 'A theremin sliding down: the pull of the magnet.'],
  'bounty-poster': ['whistle', 5, '7-4.7-9-7---4...', 'A lone whistle from a western.'],
  'mirror-shard': ['vibes', 5, '0.2.4.7..7.4.2.0', 'A phrase and its mirror image.'],
  'odd-one-out': ['pizz', 4, '2.2.2.2.2.2.5.2.', 'The same plucked note, with one that does not belong.'],
  'collectors-album': ['musicbox', 5, '0..2..4..7......', 'Three pages, then the music box plays the fourth note.'],
  snowball: ['glock', 6, '0.......0...0.00', 'Sleigh bells and a glockenspiel that gets busier as it rolls.', { beat: '....x...x.x.xxxx', drum: 'sleigh' }],
  'glass-sword': ['glass', 6, '7-------9-------', 'A glass harmonica: pure, high and easy to break.'],
  'devils-bargain': ['organ', 3, '0-----6-5-----4-', 'A church organ walking downstairs.'],
  tightrope: ['flute', 5, '0.1.2.3.4.3.2.1.', 'A flute placing one careful step after another.'],
  understudy: ['chipSoft', 5, '2...2...4...2...', 'A quiet blip shadowing the tune from the wings.'],
  // Board gambles
  'cursed-idol': ['choir', 3, '0-------1-------', 'A low choir leaning on a note that wants to move.'],
  'chain-gang': ['pizz', 2, '0..0....0..0....', 'A work song: bass plucks and chains on the backbeat.', { beat: '....x.......x..o', drum: 'chain', drum2: 'anvil' }],
  'thorn-bush': ['pluck', 5, '9..7..9..7..9.7.', 'Prickly plucks that cut across the beat.'],
  rust: ['accordion', 3, '7-6-5-4-........', 'A wheezing old squeezebox running out of air.'],
  'tar-pit': ['sub', 2, '0-----0---4-----', 'A slow, sticky sub-bass you can feel.', { beat: 'x.........x.....', drum: 'thud' }],
  decoy: ['celesta', 5, '4.5.....4.5.....', 'Two notes a step apart: which one is real?'],
  'long-fuse': ['clav', 4, '........0.2.4567', 'A fuse ticking, then racing up to the bang.', { beat: 'x...x...x.x.xxxx', drum: 'tick' }],
  'ice-block': ['celesta', 6, '7-----9-----4---', 'Slow icicles, high up.'],
  'greedy-chest': ['glock', 5, '0...02..024.0247', 'One more coin each time: the run grows as you wait.'],
  'hot-potato': ['marimba', 4, '0..7..0..7..0.7.', 'A marimba bouncing from hand to hand.'],
  'twin-seed': ['kalimba', 4, '0.0.4.4.2.2.7.7.', 'Every note comes as a pair.'],
  'fog-lantern': ['horn', 2, '0-----------4---', 'A foghorn across the water.'],
  // Board
  'field-stone': ['strings', 3, '0-------4-------', 'Strings spreading out: a bigger field.'],
  'growth-seed': ['kalimba', 5, '0.2.4.7.9.......', 'A kalimba growing up the chord like a shoot.'],
  'clarity-lens': ['bell', 5, '0.......4.......', 'Two clear bells and a lot of space.'],
  'wild-card': ['accordion', 4, '0.4.2.7.1.5.3.9.', 'A circus accordion that goes anywhere it likes.'],
  // Hearts & graces
  'mending-charm': ['harp', 4, '0.2.4.7.4.2.....', 'A harp rolling the chord: the sound of a heart coming back.'],
  'life-vessel': ['strings', 4, '2---------------', 'One warm held note. More hearts, more warmth.'],
  'life-link': ['choir', 4, '4-------2-------', 'A choir that answers when you are hurt.'],
  'soul-harvest': ['theremin', 3, '0---4---7---4---', 'A ghostly theremin collecting what is left.'],
  'revenge-linker': ['brass', 3, '....0.0.....0.4.', 'Angry brass stabs on the off-beat.'],
  'second-chance': ['vibes', 4, '4.....2.....0...', 'A close call, falling gently back home.'],
  'fortune-token': ['musicbox', 6, '7...4...9...7...', 'A lucky charm on a music box.'],
  'grace-conduit': ['harp', 5, '7.4.2.0.........', 'A harp falling like a held breath let go.'],
  'chaos-conduit': ['steel', 4, '0..2..4..9..7...', 'Steel drums stumbling into a blast.'],
  // Hints & coins
  'seeker-lens': ['pluck', 4, '0...4...0...7...', 'A plucked question: is it here? Or here?'],
  'crystal-orb': ['glass', 5, '4-----------7---', 'A crystal bowl ringing.'],
  'fortunes-favor': ['glock', 6, '4.7.4.7.........', 'Two coins clinking.'],
  'fortunes-blessing': ['bell', 6, '0...2...4...7...', 'Bells counting out a small fortune.'],
  // Time & evolutions
  'chrono-shard': ['bell', 4, '0-------........', 'A clock tower and the tick-tock under it.', { beat: 'x...o...x...o...', drum: 'woodblock', drum2: 'woodblockLo' }],
  'time-drop': ['toy', 4, '7.....4.....7...', 'Drops of time landing in a tin cup.', { beat: '..x...x...x...x.', drum: 'woodblockLo' }],
  'temporal-rift': ['saw', 3, '7654............', 'Time running backwards.'],
  'catalyst-prism': ['bell', 5, '0.4.7.9.7.4.....', 'Light through a prism, up and back.'],
  'encore-mask': ['brass', 4, '0.0.4---....7---', 'The theatre band strikes up again: encore!'],
  // Echoes & links
  'echo-stone': ['pluck', 5, '7...7.7.........', 'A note, and its echo, and its echo.'],
  'chain-reaction': ['clav', 5, '0.2.4.0.2.4.0.2.', 'Three notes knocking each other over, round and round.'],
  'cascade-core': ['harp', 6, '9.7.4.2.0.......', 'A waterfall down the harp.'],
  connector: ['pizz', 5, '0...7...0...7...', 'Two plucked notes, tied together.'],
  'web-weaver': ['vibes', 6, '0.4.7.4.0.4.7.4.', 'A web spun out of one chord.'],
  'neural-network': ['chipSoft', 6, '0.7.2.9.4.7.2.0.', 'Blips firing across the network.'],
  'echo-chamber': ['flute', 6, '4-------....4...', 'A flute in a very large room.'],
};

/**
 * ITU-R BS.1770-4 stereo K-weighted LUFS calibrated sting gains across all 60 Armory weapons
 * (jointly balanced across Classic [-27.2 LUFS] and all 5 Synthwave battle songs [-23.5 LUFS]).
 */
export const WEAPON_CALIBRATED_GAINS: Readonly<Record<string, number>> = {
  'blast-powder': 0.52, 'rainbow-charm': 1.68, 'flint-spark': 1.64, 'prismatic-ray': 1.86,
  'chaos-shard': 1.23, 'war-drum': 0.49, 'rally-horn': 0.9, pinata: 1.52,
  'amplifier-coil': 1.95, magnet: 0.75, 'bounty-poster': 0.67, 'mirror-shard': 1.39,
  'odd-one-out': 1.26, 'collectors-album': 1.63, snowball: 1.28, 'glass-sword': 1.04,
  'devils-bargain': 0.96, tightrope: 0.74, understudy: 1.54, 'cursed-idol': 1.03,
  'chain-gang': 1.22, 'thorn-bush': 1.45, rust: 0.82, 'tar-pit': 0.48,
  decoy: 1.72, 'long-fuse': 1.88, 'ice-block': 1.49, 'greedy-chest': 1.34,
  'hot-potato': 1.05, 'twin-seed': 1.19, 'fog-lantern': 0.92, 'field-stone': 1.95,
  'growth-seed': 1.16, 'clarity-lens': 1.41, 'wild-card': 0.77, 'mending-charm': 1.35,
  'life-vessel': 1.95, 'life-link': 1.29, 'soul-harvest': 0.79, 'revenge-linker': 1.54,
  'second-chance': 1.44, 'fortune-token': 1.5, 'grace-conduit': 1.24, 'chaos-conduit': 1.41,
  'seeker-lens': 1.55, 'crystal-orb': 1.17, 'fortunes-favor': 1.27, 'fortunes-blessing': 1.3,
  'chrono-shard': 1.15, 'time-drop': 1.25, 'temporal-rift': 1.9, 'catalyst-prism': 1.33,
  'encore-mask': 1.6, 'echo-stone': 1.44, 'chain-reaction': 1.93, 'cascade-core': 1.12,
  connector: 1.14, 'web-weaver': 1.31, 'neural-network': 1.51, 'echo-chamber': 0.69,
};

const DEFAULT_WEAPONS: Record<string, WeaponVoiceConfig> = Object.fromEntries(
  Object.entries(WEAPON_SEED_ROWS).map(([id, [inst, octave, riff, why, extra]]) => [
    id,
    {
      enabled: true,
      riffEnabled: true,
      stingEnabled: true,
      drumEnabled: true,
      gain: WEAPON_CALIBRATED_GAINS[id] ?? 1,
      inst,
      octave,
      pan: seatOf(id),
      riff,
      beat: extra?.beat ?? '................',
      drum: extra?.drum ?? '',
      drum2: extra?.drum2 ?? '',
      why,
    },
  ])
);

export const DEFAULT_CUE_TIERS: Record<CueName, SfxTier> = {
  slowMoDefeat: 'S', foeDefeated: 'S', perfectParry: 'S', hurt: 'S', foeStrike: 'S',
  parryWarn: 'S', killCamRiser: 'S', killCamShatter: 'S',
  parry: 'A', evoAlmost: 'A', blast: 'A', mistake: 'A', levelUp: 'A', star: 'A',
  rankSeal: 'A', friendRescued: 'A', bigHit: 'A', wave: 'A', toll: 'A', trapSprung: 'A', storyClimax: 'A', cardReveal: 'A',
  heal: 'B', graceSave: 'B', coins: 'B', foeRegen: 'B', foeMove: 'B', foeDud: 'B', foeHide: 'B',
  foeFuse: 'B', foeShuffle: 'B', foeSteal: 'B', foeGrowl: 'B', fire: 'B', hint: 'B', timeGain: 'B',
  nineLives: 'B', hotStreak: 'B', grudge: 'B', shield: 'B', patience: 'B', freeze: 'B', redeal: 'B',
  scoop: 'B', fetch: 'B', phew: 'B', ding: 'B', laser: 'B', ricochet: 'B', doubled: 'B', charged: 'B',
  warDrum: 'B', clarity: 'B', clarityEnd: 'B', pinata: 'B', pinataBreak: 'B', link: 'B', purity: 'B',
  rainbow: 'B', boonGain: 'B', catalyst: 'B', evoCharge: 'B', trapSet: 'B', trapDefused: 'B', burn: 'B',
  overkill: 'B', streakLost: 'B', sour: 'B', register: 'B', starSwoosh: 'B', coinRoll: 'B',
  weaponGet: 'B', multStep: 'B', multSlam: 'B', keyFound: 'B',
  tap: 'C', back: 'C', armed: 'C', twinkle: 'C', evoProgress: 'C', evoEnd: 'C', reelSpin: 'C', reelStop: 'C',
};

export const DEFAULT_IMMEDIATE_CUE_SET: ReadonlySet<CueName> = new Set<CueName>([
  'tap', 'back', 'slowMoDefeat', 'star', 'starSwoosh', 'rankSeal', 'storyClimax', 'keyFound', 'friendRescued',
  'mistake', 'hurt', 'parryWarn', 'parry', 'perfectParry', 'foeStrike', 'hint',
  'multStep', 'multSlam', 'register', 'weaponGet', 'reelSpin', 'reelStop',
  'killCamRiser', 'killCamShatter',
]);

/**
 * ITU-R BS.1770-4 stereo K-weighted LUFS calibrated per-cue gains across all 83 combat & UI cues
 * (strict monotonic tier hierarchy: Tier S -13.0 > Tier A -16.5 > Tier B -22.5 > Tier C -29.5 LUFS).
 */
export const CUE_CALIBRATED_GAINS: Readonly<Record<CueName, number>> = {
  // Tier S (-13.0 LUFS)
  slowMoDefeat: 0.53, foeDefeated: 0.98, perfectParry: 0.96, hurt: 0.94, foeStrike: 0.51,
  parryWarn: 1.95, killCamRiser: 0.35, killCamShatter: 0.52,
  // Tier A (-16.5 LUFS)
  parry: 1.01, evoAlmost: 1.95, blast: 1.02, mistake: 1.63, levelUp: 1.63, star: 0.45,
  rankSeal: 0.67, friendRescued: 0.83, bigHit: 0.46, wave: 0.42, toll: 1.54, trapSprung: 1.27, storyClimax: 0.9, cardReveal: 0.92,
  // Tier B (-22.5 LUFS)
  heal: 1.37, graceSave: 1.41, coins: 1.95, foeRegen: 1.21, foeMove: 1.59, foeDud: 0.53, foeHide: 1.56,
  foeFuse: 1.38, foeShuffle: 1.51, foeSteal: 1.22, foeGrowl: 1.77, fire: 1.95, hint: 1.68, timeGain: 1.18,
  nineLives: 0.75, hotStreak: 1.87, grudge: 1.92, shield: 0.44, patience: 1.38, freeze: 1.42, redeal: 1.11,
  scoop: 0.71, fetch: 1.63, phew: 1.02, ding: 1.95, laser: 1.69, ricochet: 1.64, doubled: 1.1, charged: 1.76,
  warDrum: 0.25, clarity: 1.58, clarityEnd: 1.95, pinata: 1.95, pinataBreak: 1.16, link: 1.43, purity: 0.74,
  rainbow: 1.09, boonGain: 0.84, catalyst: 0.84, evoCharge: 1.88, trapSet: 1.4, trapDefused: 1.64, burn: 0.86,
  overkill: 1.11, streakLost: 1.95, sour: 1.46, register: 0.99, starSwoosh: 1.23, coinRoll: 0.88,
  weaponGet: 1.72, multStep: 1.91, multSlam: 0.25, keyFound: 0.96,
  // Tier C (-29.5 LUFS)
  tap: 1.95, back: 1.83, armed: 1.95, twinkle: 1.59, evoProgress: 1.41, evoEnd: 1.71, reelSpin: 0.89, reelStop: 0.64,
};

const DEFAULT_CUES = Object.fromEntries(
  (Object.keys(DEFAULT_CUE_TIERS) as CueName[]).map((name) => [
    name,
    {
      enabled: true,
      gain: CUE_CALIBRATED_GAINS[name] ?? 1,
      tier: DEFAULT_CUE_TIERS[name],
      immediate: DEFAULT_IMMEDIATE_CUE_SET.has(name),
      space: 'default' as const,
      pitchShift: 0,
      speedScale: 1,
      duckMusicScale: 1,
      duckSfxScale: 1,
    },
  ])
) as Record<CueName, CueConfig>;

export const LEGACY_SFX_NAMES: readonly LegacySfxName[] = [
  'click', 'deselect', 'match', 'invalid', 'grace', 'heart', 'hint', 'graceGain', 'coin',
  'explosion', 'laser', 'ricochet', 'deal', 'confirm', 'back', 'gameOver',
  'hit', 'rainbow', 'hurt', 'levelup', 'star1', 'star2', 'star3', 'unlock',
  'foeDefeated', 'wave', 'tick', 'victory', 'whoosh', 'freeze',
];

const DEFAULT_LEGACY_SFX = Object.fromEntries(
  LEGACY_SFX_NAMES.map((name) => [name, { enabled: true, gain: 1 }])
) as Record<LegacySfxName, LayerToggleConfig>;

const makeDrum = (partial: Partial<DrumConfig>): DrumConfig => ({
  enabled: true,
  gain: 1,
  pitchStart: 0,
  pitchEnd: 0,
  toneDecay: 0.1,
  toneVol: 0,
  noiseVol: 0,
  noiseDur: 0.05,
  noiseFilter: 3000,
  noiseSweepTo: 0,
  noiseType: 'bandpass',
  noiseShort: false,
  fmRatio: 0,
  fmIndex: 0,
  fmDecay: 0.02,
  space: 'default',
  ...partial,
});

export const DEFAULT_DRUM_VOICES: Record<DrumId, DrumConfig> = {
  impactCrack: makeDrum({ pitchStart: 950, pitchEnd: 280, toneDecay: 0.022, toneVol: 0.85, noiseVol: 0.72, noiseDur: 0.02, noiseFilter: 3400, noiseSweepTo: 6200, noiseType: 'highpass', noiseShort: true, space: 'dry' }),
  impactPunch: makeDrum({ pitchStart: 240, pitchEnd: 72, toneDecay: 0.048, toneVol: 0.95, space: 'dry' }),
  kick: makeDrum({ pitchStart: 155, pitchEnd: 44, toneDecay: 0.16, toneVol: 0.85, noiseVol: 0.3, noiseDur: 0.02, noiseFilter: 3500, space: 'dry' }),
  snare: makeDrum({ pitchStart: 210, pitchEnd: 150, toneDecay: 0.07, toneVol: 0.3, noiseVol: 0.62, noiseDur: 0.13, noiseFilter: 2400 }),
  hat: makeDrum({ noiseVol: 0.26, noiseDur: 0.035, noiseFilter: 8500, noiseType: 'highpass', noiseShort: true }),
  openHat: makeDrum({ noiseVol: 0.24, noiseDur: 0.16, noiseFilter: 7500, noiseType: 'highpass', noiseShort: true }),
  clap: makeDrum({ noiseVol: 0.5, noiseDur: 0.14, noiseFilter: 1500, space: 'default' }),
  shaker: makeDrum({ noiseVol: 0.2, noiseDur: 0.05, noiseFilter: 6200, noiseType: 'highpass' }),
  tamb: makeDrum({ noiseVol: 0.24, noiseDur: 0.09, noiseFilter: 9000, noiseType: 'highpass', noiseShort: true }),
  cowbell: makeDrum({ pitchStart: 540, pitchEnd: 806, toneDecay: 0.11, toneVol: 0.34 }),
  woodblock: makeDrum({ pitchStart: 1150, toneDecay: 0.05, toneVol: 0.5, fmRatio: 2.4, fmIndex: 1.2, fmDecay: 0.02, space: 'dry' }),
  woodblockLo: makeDrum({ pitchStart: 760, toneDecay: 0.06, toneVol: 0.5, fmRatio: 2.4, fmIndex: 1.2, fmDecay: 0.02, space: 'dry' }),
  rim: makeDrum({ pitchStart: 1700, toneDecay: 0.03, toneVol: 0.4, noiseVol: 0.3, noiseDur: 0.02, noiseFilter: 4200, space: 'dry' }),
  sleigh: makeDrum({ pitchStart: 3100, toneDecay: 0.09, toneVol: 0.12 }),
  tick: makeDrum({ pitchStart: 2100, toneDecay: 0.022, toneVol: 0.34, space: 'dry' }),
  crash: makeDrum({ noiseVol: 0.44, noiseDur: 1.3, noiseFilter: 5200, noiseType: 'highpass', noiseShort: true }),
  ride: makeDrum({ noiseVol: 0.16, noiseDur: 0.3, noiseFilter: 9500, noiseType: 'highpass', noiseShort: true }),
  timpani: makeDrum({ pitchStart: 98, pitchEnd: 82, toneDecay: 0.55, toneVol: 0.8, noiseVol: 0.3, noiseDur: 0.06, noiseFilter: 700 }),
  taiko: makeDrum({ pitchStart: 120, pitchEnd: 58, toneDecay: 0.32, toneVol: 0.9, noiseVol: 0.5, noiseDur: 0.09, noiseFilter: 900, noiseType: 'lowpass' }),
  tom: makeDrum({ pitchStart: 190, pitchEnd: 110, toneDecay: 0.2, toneVol: 0.6 }),
  crackle: makeDrum({ noiseVol: 0.34, noiseDur: 0.018, noiseFilter: 3000, noiseShort: true }),
  thud: makeDrum({ pitchStart: 90, pitchEnd: 38, toneDecay: 0.24, toneVol: 0.9, noiseVol: 0.4, noiseDur: 0.1, noiseFilter: 420, noiseType: 'lowpass', space: 'dry' }),
  chain: makeDrum({ pitchStart: 2300, toneDecay: 0.05, toneVol: 0.2, fmRatio: 3.3, fmIndex: 2, fmDecay: 0.03 }),
  anvil: makeDrum({ pitchStart: 980, toneDecay: 0.4, toneVol: 0.3, fmRatio: 5.1, fmIndex: 3, fmDecay: 0.2 }),
  // Synthwave 80s LinnDrum / DMX / Simmons drum kit
  synthKick: makeDrum({ pitchStart: 165, pitchEnd: 48, toneDecay: 0.21, toneVol: 0.96, noiseVol: 0.26, noiseDur: 0.018, noiseFilter: 3200, space: 'dry' }),
  gatedSnare: makeDrum({ pitchStart: 205, pitchEnd: 132, toneDecay: 0.09, toneVol: 0.46, noiseVol: 0.72, noiseDur: 0.22, noiseFilter: 2200, noiseSweepTo: 1600, space: 'hall' }),
  synthTom: makeDrum({ pitchStart: 240, pitchEnd: 92, toneDecay: 0.26, toneVol: 0.74, noiseVol: 0.16, noiseDur: 0.04, noiseFilter: 2600, space: 'hall' }),
  brushSnare: makeDrum({ pitchStart: 260, pitchEnd: 190, toneDecay: 0.045, toneVol: 0.14, noiseVol: 0.24, noiseDur: 0.095, noiseFilter: 4600, noiseType: 'bandpass', space: 'room' }),
};

export const DEFAULT_INSTRUMENT_PATCHES: Record<InstrumentId, Patch> = {
  chip: { osc: 'pulse', duty: 0.25, a: 0.004, d: 0.3, s: 0.65, r: 0.04, vol: 0.16 },
  chipSoft: { osc: 'pulse', duty: 0.5, a: 0.004, d: 0.12, s: 0, r: 0.04, vol: 0.2 },
  bell: { osc: 'sine', fm: { ratio: 3.5, index: 2.2, decay: 0.35 }, a: 0.002, d: 1.1, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  glock: { osc: 'sine', partials: [[4, 0.28]], fm: { ratio: 7, index: 0.6, decay: 0.05 }, a: 0.001, d: 0.5, s: 0, r: 0.1, vol: 0.2, space: 'hall' },
  celesta: { osc: 'triangle', fm: { ratio: 4, index: 0.9, decay: 0.12 }, a: 0.002, d: 0.7, s: 0, r: 0.1, vol: 0.2, space: 'room' },
  musicbox: { osc: 'sine', fm: { ratio: 5.4, index: 1.4, decay: 0.2 }, partials: [[2, 0.15]], a: 0.001, d: 0.9, s: 0, r: 0.1, vol: 0.17, space: 'hall' },
  kalimba: { osc: 'sine', fm: { ratio: 2.76, index: 1.3, decay: 0.06 }, a: 0.001, d: 0.42, s: 0, r: 0.1, vol: 0.24, space: 'room' },
  marimba: { osc: 'sine', partials: [[4, 0.22]], fm: { ratio: 1, index: 0.7, decay: 0.03 }, a: 0.001, d: 0.28, s: 0, r: 0.05, vol: 0.27, space: 'room' },
  vibes: { osc: 'sine', fm: { ratio: 4, index: 0.45, decay: 0.3 }, vibrato: 0.004, a: 0.003, d: 1.3, s: 0, r: 0.2, vol: 0.2, space: 'hall' },
  steel: { osc: 'sine', partials: [[2, 0.35]], fm: { ratio: 2, index: 1.5, decay: 0.14 }, a: 0.002, d: 0.55, s: 0, r: 0.1, vol: 0.2, space: 'room' },
  pluck: { osc: 'sawtooth', lp: { hz: 2.2, track: true, env: 5, decay: 0.12, q: 1.2 }, a: 0.002, d: 0.26, s: 0, r: 0.05, vol: 0.26, space: 'room' },
  harp: { osc: 'triangle', partials: [[2, 0.3], [3, 0.1]], a: 0.003, d: 0.9, s: 0, r: 0.2, vol: 0.24, space: 'hall' },
  pizz: { osc: 'triangle', partials: [[2, 0.2]], lp: { hz: 2600 }, a: 0.002, d: 0.16, s: 0, r: 0.04, vol: 0.28, space: 'room' },
  banjo: { osc: 'pulse', duty: 0.25, lp: { hz: 3, track: true, env: 4, decay: 0.07 }, a: 0.001, d: 0.3, s: 0, r: 0.05, vol: 0.23, space: 'room' },
  clav: { osc: 'pulse', duty: 0.125, lp: { hz: 4, track: true, env: 3, decay: 0.05, q: 2 }, a: 0.001, d: 0.15, s: 0, r: 0.03, vol: 0.28 },
  brass: { osc: 'sawtooth', detune: 9, lp: { hz: 2.5, track: true, env: 2.2, decay: 0.18 }, a: 0.03, d: 0.2, s: 0.75, r: 0.09, vol: 0.14, space: 'room' },
  brassStab: { osc: 'sawtooth', detune: 7, lp: { hz: 3.2, track: true, env: 2.8, decay: 0.09 }, a: 0.005, d: 0.14, s: 0.55, r: 0.06, vol: 0.16, space: 'sfxRoom' },
  horn: { osc: 'triangle', partials: [[2, 0.35], [3, 0.12]], lp: { hz: 1500 }, a: 0.05, d: 0.2, s: 0.8, r: 0.12, vol: 0.2, space: 'hall' },
  strings: { osc: 'sawtooth', detune: 13, lp: { hz: 2300 }, vibrato: 0.003, a: 0.11, d: 0.3, s: 0.8, r: 0.3, vol: 0.13, space: 'hall' },
  choir: { osc: 'triangle', detune: 10, partials: [[2, 0.25]], lp: { hz: 1100 }, vibrato: 0.005, a: 0.14, d: 0.3, s: 0.85, r: 0.35, vol: 0.18, space: 'hall' },
  organ: { osc: 'sine', partials: [[2, 0.5], [3, 0.3], [4, 0.18]], a: 0.008, d: 0.1, s: 0.9, r: 0.06, vol: 0.13, space: 'room' },
  glass: { osc: 'sine', fm: { ratio: 2, index: 0.3, decay: 0.5 }, a: 0.07, d: 1.5, s: 0, r: 0.3, vol: 0.2, space: 'hall' },
  flute: { osc: 'triangle', vibrato: 0.006, a: 0.04, d: 0.15, s: 0.85, r: 0.08, vol: 0.24, space: 'room' },
  whistle: { osc: 'sine', vibrato: 0.008, a: 0.03, d: 0.1, s: 0.9, r: 0.06, vol: 0.2, space: 'room' },
  accordion: { osc: 'pulse', duty: 0.5, detune: 7, lp: { hz: 2800 }, a: 0.03, d: 0.1, s: 0.9, r: 0.07, vol: 0.13 },
  saw: { osc: 'sawtooth', detune: 19, lp: { hz: 5, track: true, env: 1.5, decay: 0.2 }, a: 0.004, d: 0.3, s: 0.45, r: 0.12, vol: 0.14, space: 'echo' },
  theremin: { osc: 'sine', vibrato: 0.012, a: 0.06, d: 0.2, s: 0.9, r: 0.2, vol: 0.2, space: 'hall' },
  sub: { osc: 'sine', partials: [[2, 0.32], [3, 0.14]], lp: { hz: 480 }, a: 0.004, d: 0.3, s: 0.6, r: 0.08, vol: 0.24 },
  toy: { osc: 'triangle', fm: { ratio: 6, index: 0.5, decay: 0.04 }, a: 0.001, d: 0.22, s: 0, r: 0.04, vol: 0.22 },
  // Synthwave / Outrun / Chillsynth / Darksynth patches
  junoPad: { osc: 'sawtooth', detune: 16, partials: [[0.5, 0.16], [2, 0.12]], lp: { hz: 2200, q: 0.9 }, vibrato: 0.003, a: 0.06, d: 0.4, s: 0.82, r: 0.35, vol: 0.12, space: 'hall' },
  synthBass: { osc: 'sawtooth', detune: 6, partials: [[0.5, 0.45]], lp: { hz: 3.4, track: true, env: 2.6, decay: 0.09, q: 1.5 }, a: 0.003, d: 0.16, s: 0.42, r: 0.04, vol: 0.23, space: 'dry' },
  fmBass: { osc: 'sawtooth', partials: [[0.5, 0.5]], fm: { ratio: 2, index: 2.6, decay: 0.07 }, lp: { hz: 4.2, track: true, env: 3.2, decay: 0.08, q: 2.1 }, a: 0.002, d: 0.18, s: 0.32, r: 0.035, vol: 0.22, space: 'dry' },
  fuzzBass: { osc: 'square', detune: 11, partials: [[0.5, 0.48], [3, 0.2]], fm: { ratio: 1.5, index: 1.4, decay: 0.12 }, lp: { hz: 1900, env: 1.6, decay: 0.08, q: 1.8 }, a: 0.002, d: 0.18, s: 0.52, r: 0.04, vol: 0.14, space: 'dry' },
  retroBrass: { osc: 'sawtooth', detune: 14, partials: [[0.5, 0.25]], lp: { hz: 3.0, track: true, env: 2.6, decay: 0.22, q: 1.1 }, vibrato: 0.004, a: 0.025, d: 0.25, s: 0.72, r: 0.16, vol: 0.14, space: 'hall' },
  funkGuitar: { osc: 'pulse', duty: 0.25, detune: 5, lp: { hz: 3400, env: 1.8, decay: 0.045, q: 1.6 }, a: 0.001, d: 0.11, s: 0, r: 0.025, vol: 0.17, space: 'room' },
  vocalChop: { osc: 'sawtooth', detune: 9, fm: { ratio: 3.0, index: 1.1, decay: 0.09 }, lp: { hz: 2400, env: 1.2, decay: 0.08, q: 3.2 }, a: 0.006, d: 0.18, s: 0.2, r: 0.06, vol: 0.16, space: 'hall' },
  cosmicLead: { osc: 'sawtooth', detune: 12, partials: [[2, 0.14]], lp: { hz: 3200, env: 1.2, decay: 0.18, q: 1.1 }, vibrato: 0.006, a: 0.018, d: 0.28, s: 0.78, r: 0.22, vol: 0.17, space: 'echo' },
  shredLead: { osc: 'pulse', duty: 0.125, detune: 15, fm: { ratio: 2.0, index: 1.8, decay: 0.08 }, lp: { hz: 4600, env: 2.4, decay: 0.11, q: 2.2 }, vibrato: 0.008, a: 0.004, d: 0.22, s: 0.74, r: 0.14, vol: 0.16, space: 'echo' },
  arpPluck: { osc: 'sawtooth', detune: 7, lp: { hz: 2.6, track: true, env: 4.2, decay: 0.09, q: 1.5 }, a: 0.002, d: 0.19, s: 0, r: 0.04, vol: 0.18, space: 'echo' },
};

export const FACTORY_AUDIO_CONFIG: AudioConfig = {
  schemaVersion: AUDIO_CONFIG_SCHEMA_VERSION,
  soundtrack: {
    activeSong: 'cloudline-drift',
    dynamicPitchShift: false,
    sidechainDepth: 1.0,
    overworldLightSnare: true,
    songOverrides: {
      'velvet-guillotine': { gain: 1.16, bpmScale: 1 },
      'cloudline-drift': { gain: 1.03, bpmScale: 1 },
      'redline-interceptor': { gain: 1.01, bpmScale: 1 },
      'sunset-boulevard': { gain: 1.24, bpmScale: 1 },
      'orbital-drift': { gain: 1.1, bpmScale: 1 },
      classic: { gain: 1, bpmScale: 1 },
    },
  },
  volumes: {
    master: 1,
    music: 1,
    sfx: 1,
    ambience: 1,
  },
  buses: {
    musicBusGain: 0.32,
    sfxBusGain: 0.6,
    ambienceBusGain: 0.1,
    sfxTierGains: { S: 1.0, A: 0.82, B: 0.68, C: 0.48 },
    maxVoices: 56,
    maxOscFreqHz: 4200,
    foldFreqHz: 2600,
  },
  master: {
    gain: 0.88,
    hpfHz: 70,
    hpfQ: 0.707,
    presenceHz: 4000,
    presenceQ: 0.9,
    presenceGainDb: -3,
    lpfHz: 10500,
    limiterThreshold: -6,
    limiterKnee: 2,
    limiterRatio: 20,
    limiterAttack: 0.001,
    limiterRelease: 0.09,
    softClipDrive: 1.15,
  },
  musicBalance: {
    pocketHz: 2900,
    pocketQ: 1.0,
    pocketGainDb: -2.5,
    chipLeadLpfHz: 4200,
    chipLeadTame: 0.72,
    leadStackDuck: 0.45,
  },
  space: {
    hallSeconds: 1.7,
    hallOutGain: 0.7,
    sfxRoomSeconds: 0.35,
    sfxRoomOutGain: 0.45,
    sfxRoomSendScale: 0.18,
    sfxHallSendScale: 0.38,
    musicEchoFeedback: 0.36,
    musicEchoFilterHz: 3200,
    musicEchoSteps: 3,
    musicSends: {
      dry: [0, 0],
      room: [0.16, 0],
      hall: [0.42, 0.06],
      echo: [0.2, 0.34],
    },
  },
  ducking: {
    musicDuckScale: 1,
    musicDuckReleaseScale: 1,
    sfxDuckScale: 1,
    sfxDuckReleaseScale: 1,
    ambienceDuckScale: 1,
  },
  musicLayers: {
    layers: {
      lead: { enabled: true, gain: 1 },
      worldColour: { enabled: true, gain: 1.36 },
      counter: { enabled: true, gain: 1 },
      bass: { enabled: true, gain: 0.89 },
      subBass: { enabled: true, gain: 1.75 },
      arp: { enabled: true, gain: 1.75 },
      pad: { enabled: true, gain: 0.9 },
      drums: { enabled: true, gain: 0.98 },
      weaponRiffs: { enabled: true, gain: 0.68 },
      evolutionLayer: { enabled: true, gain: 0.69 },
    },
    riffVol: 1.2,
    riffHeat: 0.8,
    evolutionGrooves: {
      fourFloor: 'k.h.kcohk.h.kcoh',
      gallop: 'k.hkk.hks.hkk.hk',
      breakbeat: 'k.h.s.hk.kh.s.hh',
      march: 'k.ssk.s.k.ssksss',
    },
    loungeDrums: 'k...h..hs...h..h',
  },
  director: {
    clockShare: 0.25,
    clockSeconds: 20,
    racingSeconds: 8,
    finisherHp: 0.2,
    idleStartMs: 10000,
    idleThinMs: 16000,
    idleQuietMs: 34000,
    idleLeadFloor: 0.35,
    idleFilterFloorHz: 9500,
    evolutionFadeMs: 5000,
    comboTempo: 0.02,
    comboTempoCap: 0.1,
    maxTempo: 1.18,
    idlePatiencePerTrait: 0.4,
    darkLeadArrangements: ['woods', 'boss', 'story'],
  },
  statuses: {
    heartbeat: { enabled: true, gain: 1 },
    lastHeartMuffle: true,
    lastHeartDarkMode: true,
    clockTick: { enabled: true, gain: 1 },
    clockRace: { enabled: true, gain: 1 },
    finisherRoll: { enabled: true, gain: 1 },
    frozen: { enabled: true, gain: 1 },
    idleFade: true,
    lounge: true,
    pauseMuffle: true,
    evolutionLift: true,
    alertCap: 2,
    alerts: {
      bombSoon: { enabled: true, gain: 1 },
      fuseHot: { enabled: true, gain: 1 },
      potatoSoon: { enabled: true, gain: 1 },
      thornSoon: { enabled: true, gain: 1 },
      glassLow: { enabled: true, gain: 1 },
      cursed: { enabled: true, gain: 1 },
    },
  },
  arrangements: {
    title: {
      enabled: true, bpm: 96, key: 0, mode: 'ionian', worldColour: 'kalimba',
      leadDuty: 0.5, leadOctave: 0, leadVibrato: 0.005, leadVol: 0.53,
      bass: 'R-------5-------', bassOctave: 2, drums: '................',
      arp: false, arpDuty: 0.25, useB: true, sectionB: 'calm', style: 'title',
    },
    story: {
      enabled: true, bpm: 88, key: 0, mode: 'aeolian', worldColour: 'celesta',
      leadDuty: 0.5, leadOctave: 0, leadVibrato: 0.006, leadVol: 0.66,
      bass: 'R-----------5---', bassOctave: 2, drums: '................',
      arp: false, arpDuty: 0.25, useB: true, sectionB: 'calm', style: 'story',
    },
    camp: {
      enabled: true, bpm: 98, key: 0, mode: 'ionian', worldColour: 'harp',
      leadDuty: 0.5, leadOctave: 0, leadVibrato: 0.004, leadVol: 0.63,
      bass: 'R...5...R...5...', bassOctave: 2, drums: '....h.......h...',
      arp: false, arpDuty: 0.25, useB: true, sectionB: 'calm', style: 'camp',
    },
    map: {
      enabled: true, bpm: 108, key: 0, mode: 'ionian', worldColour: 'celesta',
      leadDuty: 0.5, leadOctave: 0, leadVibrato: 0.004, leadVol: 0.38,
      bass: 'R...5...R...5.8.', bassOctave: 2, drums: 'k...h...s...h...',
      arp: false, arpDuty: 0.125, useB: true, sectionB: 'calm', style: 'map',
    },
    meadow: {
      enabled: true, bpm: 118, key: 0, mode: 'ionian', worldColour: 'glock',
      leadDuty: 0.5, leadOctave: 0, leadVibrato: 0.003, leadVol: 0.37,
      bass: 'R..R5...R..R5.8.', bassOctave: 2, drums: 'k.h.s.h.k.h.s.h.',
      arp: false, arpDuty: 0.125, useB: true, sectionB: 'battle', style: 'battle',
    },
    woods: {
      enabled: true, bpm: 122, key: 0, mode: 'dorian', worldColour: 'flute',
      leadDuty: 0.25, leadOctave: 0, leadVibrato: 0.008, leadVol: 0.61,
      bass: 'R..R5...8..5..3.', bassOctave: 2, drums: 'k.h...h.s.h...h.',
      arp: true, arpDuty: 0.125, useB: true, sectionB: 'battle', style: 'battle',
    },
    canyon: {
      enabled: true, bpm: 128, key: 0, mode: 'mixolydian', worldColour: 'banjo',
      leadDuty: 0.125, leadOctave: 0, leadVibrato: 0.004, leadVol: 0.93,
      bass: 'R.R.8.R.R.R.8.5.', bassOctave: 2, drums: 'k.h.s.hkk.h.s.hh',
      arp: false, arpDuty: 0.25, useB: true, sectionB: 'battle', style: 'battle',
    },
    peaks: {
      enabled: true, bpm: 124, key: 0, mode: 'lydian', worldColour: 'celesta',
      leadDuty: 0.5, leadOctave: 12, leadVibrato: 0.006, leadVol: 0.46,
      bass: 'R-------5-------', bassOctave: 2, drums: 'k.....h.s.....h.',
      arp: true, arpDuty: 0.25, useB: true, sectionB: 'battle', style: 'battle',
    },
    summit: {
      enabled: true, bpm: 136, key: 0, mode: 'mixolydian', worldColour: 'celesta',
      leadDuty: 0.25, leadOctave: 0, leadVibrato: 0.004, leadVol: 0.62,
      bass: 'R.R85.R.R.R85.78', bassOctave: 2, drums: 'k.hks.h.k.hks.oh',
      arp: true, arpDuty: 0.125, useB: true, sectionB: 'battle', style: 'battle',
    },
    boss: {
      enabled: true, bpm: 148, key: 0, mode: 'aeolian', worldColour: 'brass',
      leadDuty: 0.125, leadOctave: 0, leadVibrato: 0.002, leadVol: 0.93,
      bass: 'RR8RRR8RRR8R5585', bassOctave: 2, drums: 'khshkhshkkshkhss',
      arp: true, arpDuty: 0.125, useB: true, sectionB: 'battle', style: 'battle',
    },
  },
  melodies: {
    introPickup: '. . . . G4 - B4 - D5 - G5 - B5 - D6 -',
    theme: [
      'E5 - G5 - C6 - - - B5 - G5 - E5 - - -',
      'A5 - - - G5 - E5 - C5 - D5 - E5 - - -',
      'F5 - A5 - C6 - A5 - G5 - F5 - E5 - D5 -',
      'D5 - - - G5 - - - B4 - D5 - G5 - - -',
      'E5 - G5 - C6 - - - D6 - C6 - B5 - G5 -',
      'A5 - - - C6 - A5 - E5 - - - G5 - - -',
      'F5 - E5 - F5 - A5 - G5 - F5 - E5 - D5 -',
      'D5 - E5 - G5 - B4 - D5 - - - - - . .',
    ].join(' | '),
    themeB: [
      'C5 - - - E5 - - - G5 - - - E5 - - -',
      'A4 - - - C5 - - - E5 - - - C5 - - -',
      'F4 - - - A4 - - - C5 - - - A4 - - -',
      'G4 - - - B4 - - - D5 - - - G5 - - -',
      'C5 - E5 - G5 - E5 - C5 - E5 - G5 - - -',
      'A4 - C5 - E5 - C5 - A4 - C5 - E5 - - -',
      'F4 - A4 - C5 - F5 - E5 - D5 - C5 - B4 -',
      'G4 - - - - - - - . . . . . . . .',
    ].join(' | '),
    themeBattleB: [
      'G5 - . E5 G5 - A5 - G5 - . E5 C5 - - -',
      'A5 - . G5 A5 - C6 - A5 - . E5 A4 - C5 -',
      'F5 - . A5 C6 - A5 - G5 - . F5 E5 - D5 -',
      'G5 - . F5 G5 - B5 - D6 - - - G5 - . .',
      'C6 - . B5 C6 - D6 - E6 - . D6 C6 - G5 -',
      'A5 - . C6 E6 - D6 - C6 - . A5 G5 - E5 -',
      'F5 - A5 - C6 - D6 - C6 - A5 - G5 - F5 -',
      'G5 - A5 - B5 - D6 - G5 - - - . . . .',
    ].join(' | '),
  },
  weapons: DEFAULT_WEAPONS,
  evolutions: {
    enabled: true,
    fanfareGain: 1,
    layerGain: 1,
    overrides: {},
  },
  payouts: {
    enabled: true,
    tierGains: [0.56, 0.79, 1.0, 1.12],
    hitSizes: [10, 25, 50],
    jackpotChain: 5,
    maxChain: 12,
    soundAfterPictureMs: 16,
  },
  cues: DEFAULT_CUES,
  legacySfx: DEFAULT_LEGACY_SFX,
  fighters: {
    enabled: true,
    cooldownMs: 1800,
    voices: {
      'Orange Tabby': { enabled: true, gain: 1, pan: -0.22, primaryInst: 'flute', secondary: 'whistle' },
      'Sly Fox': { enabled: true, gain: 1, pan: 0.24, primaryInst: 'clav', secondary: 'banjo' },
      Panda: { enabled: true, gain: 1, pan: -0.18, primaryInst: 'horn', secondary: 'brassStab' },
      'Emperor Penguin': { enabled: true, gain: 1, pan: 0.2, primaryInst: 'celesta', secondary: 'glass' },
      Corgi: { enabled: true, gain: 1, pan: -0.25, primaryInst: 'marimba', secondary: 'woodblock' },
      Axolotl: { enabled: true, gain: 1, pan: 0.22, primaryInst: 'vibes', secondary: 'woodblockLo' },
      'Cairn Turtle': { enabled: true, gain: 1, pan: -0.2, primaryInst: 'sub', secondary: 'taiko' },
      'Ember Tiger': { enabled: true, gain: 1, pan: 0.22, primaryInst: 'brass', secondary: 'crackle' },
      'Plump Pig': { enabled: true, gain: 1, pan: -0.24, primaryInst: 'kalimba', secondary: 'glock' },
      'Bandit Raccoon': { enabled: true, gain: 1, pan: 0.25, primaryInst: 'accordion', secondary: 'pizz' },
      'Crafty Platypus': { enabled: true, gain: 1, pan: -0.21, primaryInst: 'theremin', secondary: 'harp' },
      'Chill Capybara': { enabled: true, gain: 1, pan: 0.21, primaryInst: 'saw', secondary: 'bell' },
      'Sleepy Sloth': { enabled: true, gain: 1, pan: -0.23, primaryInst: 'pluck', secondary: 'rim' },
      'March Hare': { enabled: true, gain: 1, pan: 0.23, primaryInst: 'toy', secondary: 'tick' },
      Monkey: { enabled: true, gain: 1, pan: -0.22, primaryInst: 'steel', secondary: 'tom' },
    },
  },
  instruments: DEFAULT_INSTRUMENT_PATCHES,
  drums: {
    voices: DEFAULT_DRUM_VOICES,
    oneShots: {
      riser: { enabled: true, gain: 1 },
      downlifter: { enabled: true, gain: 1 },
      subDrop: { enabled: true, gain: 1 },
    },
  },
  ambience: {
    enabled: true,
    profiles: {
      meadowAir: {
        enabled: true, label: 'Meadow Rustle', filterType: 'bandpass',
        filterHz: 620, filterQ: 0.9, lfoHz: 0.16, lfoDepth: 0.22, gain: 0.72,
        crackle: false, crackleGain: 0.45, crackleHz: 2800,
      },
      woodlandBreeze: {
        enabled: true, label: 'Woodland Breeze', filterType: 'bandpass',
        filterHz: 460, filterQ: 1.4, lfoHz: 0.12, lfoDepth: 0.3, gain: 0.78,
        crackle: false, crackleGain: 0.45, crackleHz: 2800,
      },
      campfire: {
        enabled: true, label: 'Campfire Crackle', filterType: 'lowpass',
        filterHz: 320, filterQ: 0.7, lfoHz: 0.24, lfoDepth: 0.18, gain: 0.7,
        crackle: true, crackleGain: 0.45, crackleHz: 2800,
      },
      mountainWind: {
        enabled: true, label: 'High-Altitude Wind', filterType: 'bandpass',
        filterHz: 940, filterQ: 2.1, lfoHz: 0.21, lfoDepth: 0.34, gain: 0.68,
        crackle: false, crackleGain: 0.45, crackleHz: 2800,
      },
    },
    biomeMap: {
      meadow: 'meadowAir',
      map: 'meadowAir',
      title: 'meadowAir',
      woods: 'woodlandBreeze',
      story: 'woodlandBreeze',
      camp: 'campfire',
      canyon: 'campfire',
      peaks: 'mountainWind',
      summit: 'mountainWind',
      boss: 'mountainWind',
    },
  },
};

export const AUDIO_CONFIG_SECTIONS: readonly AudioConfigSection[] = [
  'soundtrack',
  'volumes',
  'buses',
  'master',
  'musicBalance',
  'space',
  'ducking',
  'musicLayers',
  'director',
  'statuses',
  'arrangements',
  'melodies',
  'weapons',
  'evolutions',
  'payouts',
  'cues',
  'legacySfx',
  'fighters',
  'instruments',
  'drums',
  'ambience',
];
