/**
 * Canonical factory defaults and schema types for TrioEvo' unified audio system.
 * Pure data only (zero AudioContext, React, or MMKV side effects).
 */
import { hashOf } from './theory';
import type {
  AmbienceBiome, AmbienceKind, ArrangementStyle, CueName, DrumId, Duty,
  EvolutionGroove, FighterVoiceId, InstrumentId, ModeName, Patch, SfxTier,
  SongId, SongMetadata, Space,
} from './types';

export const SONG_IDS: readonly SongId[] = [
  'classic', 'cloudline-drift', 'velvet-guillotine', 'redline-interceptor', 'sunset-boulevard', 'orbital-drift',
];

const meta = (
  id: SongId, title: string, tagline: string, inspiredBy: string, genre: string,
  bpm: number, keyLabel: string, mode: ModeName, accentHex: string, isClassic?: boolean
): SongMetadata => ({ id, title, tagline, inspiredBy, genre, bpm, keyLabel, mode, accentHex, ...(isClassic ? { isClassic } : {}) });

export const SONG_CATALOG: Record<SongId, SongMetadata> = {
  'velvet-guillotine': meta('velvet-guillotine', 'Velvet Guillotine', 'French-electro funk stomp, slap/fuzz bass & midnight synth drops', 'Original TrioEvo Darksynth Score · Heavy Bass & Electro Stomp', 'Darksynth · French Electro', 108, 'G Minor', 'aeolian', '#D93B58'),
  'cloudline-drift': meta('cloudline-drift', 'Cloudline Drift', 'Warm cassette chillsynth, Bar-6 sunset lift & velvety Juno pads', 'Original TrioEvo Chillsynth Score · Warm Tape Pads & Horizon Arps', 'Chillsynth · Dreamwave', 110, 'E Minor Hex', 'dorian', '#3B9BD9'),
  'redline-interceptor': meta('redline-interceptor', 'Redline Interceptor', '126 BPM midnight turbo outrun, 16th saw bass & twin-lead shred', 'Original TrioEvo Outrun Score · Turbo Saw Bass & Twin Leads', 'Turbo Outrun · Action', 126, 'D Minor', 'aeolian', '#F26419'),
  'sunset-boulevard': meta('sunset-boulevard', 'Sunset Boulevard', 'Miami synth-funk boogie, 9 dB sidechain bounce & formant chops', 'Original TrioEvo Synth-Funk Score · Sidechain Boogie & Brass', 'Synth-Funk · Miami Boogie', 106, 'A Minor', 'aeolian', '#E85DA8'),
  'orbital-drift': meta('orbital-drift', 'Orbital Drift', 'Zero-G spacewave, plush sub cushion & sparkling starlight arps', 'Original TrioEvo Spacewave Score · Plush Sub & Starlight Arps', 'Spacewave · Cosmic Chill', 102, 'C Dorian (-8c)', 'dorian', '#6C63FF'),
  classic: meta('classic', 'Classic TrioEvo', 'Adaptive chiptune adventure score with 10 biome & boss arrangements', 'Original TrioEvo Adaptive Score · 10 World & Boss Themes', 'Classic Chiptune', 118, 'C Modal', 'ionian', '#E0A82E', true),
};

export interface SongOverrideConfig { gain: number; bpmScale: number }
export interface SoundtrackConfig {
  activeSong: SongId;
  dynamicPitchShift: boolean;
  sidechainDepth: number;
  overworldLightSnare: boolean;
  songOverrides: Record<SongId, SongOverrideConfig>;
}

export const AUDIO_CONFIG_SCHEMA_VERSION = 1 as const;

export type LegacySfxName =
  | 'click' | 'deselect' | 'match' | 'invalid' | 'heart' | 'hint' | 'coin'
  | 'explosion' | 'laser' | 'ricochet' | 'deal' | 'confirm' | 'back' | 'gameOver'
  | 'hit' | 'rainbow' | 'hurt' | 'levelup' | 'star1' | 'star2' | 'star3' | 'unlock'
  | 'foeDefeated' | 'wave' | 'tick' | 'victory' | 'whoosh' | 'freeze';

export interface VolumesConfig { master: number; music: number; sfx: number; ambience: number }
export interface BusesConfig {
  musicBusGain: number; sfxBusGain: number; ambienceBusGain: number;
  sfxTierGains: Record<SfxTier, number>;
  maxVoices: number; maxOscFreqHz: number; foldFreqHz: number;
}
export interface MasterBusConfig {
  gain: number; hpfHz: number; hpfQ: number; presenceHz: number; presenceQ: number; presenceGainDb: number;
  lpfHz: number; limiterThreshold: number; limiterKnee: number; limiterRatio: number;
  limiterAttack: number; limiterRelease: number; softClipDrive: number;
}
export interface MusicBalanceConfig {
  pocketHz: number; pocketQ: number; pocketGainDb: number;
  chipLeadLpfHz: number; chipLeadTame: number; leadStackDuck: number;
}
export interface SpaceConfig {
  hallSeconds: number; hallOutGain: number; sfxRoomSeconds: number; sfxRoomOutGain: number;
  sfxRoomSendScale: number; sfxHallSendScale: number; musicEchoFeedback: number;
  musicEchoFilterHz: number; musicEchoSteps: number;
  musicSends: Record<'dry' | 'room' | 'hall' | 'echo', [number, number]>;
}
export interface DuckingConfig {
  musicDuckScale: number; musicDuckReleaseScale: number;
  sfxDuckScale: number; sfxDuckReleaseScale: number; ambienceDuckScale: number;
}
export interface LayerToggleConfig { enabled: boolean; gain: number }
export type MusicLayerKey =
  | 'lead' | 'worldColour' | 'counter' | 'bass' | 'subBass'
  | 'arp' | 'pad' | 'drums' | 'weaponRiffs' | 'evolutionLayer';
export interface MusicLayersConfig {
  layers: Record<MusicLayerKey, LayerToggleConfig>;
  riffVol: number; riffHeat: number;
  evolutionGrooves: Record<EvolutionGroove, string>;
  loungeDrums: string;
}
export interface DirectorConfig {
  clockShare: number; clockSeconds: number; racingSeconds: number; finisherHp: number;
  idleStartMs: number; idleThinMs: number; idleQuietMs: number;
  idleLeadFloor: number; idleFilterFloorHz: number; evolutionFadeMs: number;
  comboTempo: number; comboTempoCap: number; maxTempo: number;
  idlePatiencePerTrait: number; darkLeadArrangements: string[];
}
export type BoardAlertKey = 'bombSoon' | 'fuseHot' | 'potatoSoon' | 'thornSoon' | 'glassLow' | 'cursed';
export interface StatusesConfig {
  heartbeat: LayerToggleConfig; lastHeartMuffle: boolean; lastHeartDarkMode: boolean;
  clockTick: LayerToggleConfig; clockRace: LayerToggleConfig; finisherRoll: LayerToggleConfig;
  frozen: LayerToggleConfig; idleFade: boolean; lounge: boolean; pauseMuffle: boolean;
  evolutionLift: boolean; alertCap: number;
  alerts: Record<BoardAlertKey, LayerToggleConfig>;
}
export interface ArrangementConfig {
  enabled: boolean; bpm: number; key: number; mode: ModeName; worldColour: InstrumentId;
  leadDuty: Duty; leadOctave: number; leadVibrato: number; leadVol: number;
  bass: string; bassOctave: number; drums: string; arp: boolean; arpDuty: Duty;
  useB: boolean; sectionB: 'calm' | 'battle'; style: ArrangementStyle;
}
export interface MelodiesConfig { introPickup: string; theme: string; themeB: string; themeBattleB: string }
export interface WeaponVoiceConfig {
  enabled: boolean; riffEnabled: boolean; stingEnabled: boolean; drumEnabled: boolean; gain: number;
  inst: InstrumentId; octave: number; pan: number; riff: string; beat: string;
  drum: DrumId | ''; drum2: DrumId | ''; why: string;
}
export interface EvolutionOverrideConfig {
  enabled: boolean; gain: number; lift: number; brighten: number; groove: EvolutionGroove;
  leadInst: InstrumentId; companionInst: InstrumentId; fanfare: number[];
}
export interface EvolutionsConfig {
  enabled: boolean; fanfareGain: number; layerGain: number;
  overrides: Record<string, Partial<EvolutionOverrideConfig>>;
}
export interface PayoutsConfig {
  enabled: boolean; tierGains: [number, number, number, number]; hitSizes: [number, number, number];
  jackpotChain: number; maxChain: number; soundAfterPictureMs: number;
}
export interface CueConfig {
  enabled: boolean; gain: number; tier: SfxTier; immediate: boolean; space: Space | 'default';
  pitchShift: number; speedScale: number; duckMusicScale: number; duckSfxScale: number;
}
export interface FighterVoiceConfig {
  enabled: boolean; gain: number; pan: number; primaryInst: InstrumentId; secondary: InstrumentId | DrumId;
}
export interface FightersConfig {
  enabled: boolean; cooldownMs: number; voices: Record<FighterVoiceId, FighterVoiceConfig>;
}
export interface DrumConfig {
  enabled: boolean; gain: number; pitchStart: number; pitchEnd: number; toneDecay: number; toneVol: number;
  noiseVol: number; noiseDur: number; noiseFilter: number; noiseSweepTo: number;
  noiseType: 'bandpass' | 'highpass' | 'lowpass'; noiseShort: boolean;
  fmRatio: number; fmIndex: number; fmDecay: number; space: Space | 'default';
}
export interface DrumsConfig {
  voices: Record<DrumId, DrumConfig>;
  oneShots: { riser: LayerToggleConfig; downlifter: LayerToggleConfig; subDrop: LayerToggleConfig };
}
export interface AmbienceProfileConfig {
  enabled: boolean; label: string; filterType: BiquadFilterType; filterHz: number; filterQ: number;
  lfoHz: number; lfoDepth: number; gain: number; crackle: boolean; crackleGain: number; crackleHz: number;
}
export interface AmbienceConfig {
  enabled: boolean;
  profiles: Record<AmbienceKind, AmbienceProfileConfig>;
  biomeMap: Record<AmbienceBiome, AmbienceKind>;
}
export interface AudioConfig {
  schemaVersion: typeof AUDIO_CONFIG_SCHEMA_VERSION;
  soundtrack: SoundtrackConfig; volumes: VolumesConfig; buses: BusesConfig; master: MasterBusConfig;
  musicBalance: MusicBalanceConfig; space: SpaceConfig; ducking: DuckingConfig;
  musicLayers: MusicLayersConfig; director: DirectorConfig; statuses: StatusesConfig;
  arrangements: Record<string, ArrangementConfig>; melodies: MelodiesConfig;
  weapons: Record<string, WeaponVoiceConfig>; evolutions: EvolutionsConfig; payouts: PayoutsConfig;
  cues: Record<CueName, CueConfig>; legacySfx: Record<LegacySfxName, LayerToggleConfig>;
  fighters: FightersConfig; instruments: Record<InstrumentId, Patch>; drums: DrumsConfig; ambience: AmbienceConfig;
}
export type AudioConfigSection = Exclude<keyof AudioConfig, 'schemaVersion'>;

export const rawSeatOf = (id: string): number => {
  const h = hashOf(id);
  return (h & 1 ? 1 : -1) * (0.25 + ((h >>> 3) % 5) * 0.1);
};
const seatOf = (id: string): number => Math.round(rawSeatOf(id) * 100) / 100;

export type WeaponSeedRow = [
  inst: InstrumentId, octave: number, riff: string, why: string,
  extra?: { beat?: string; drum?: DrumId; drum2?: DrumId },
];

export const WEAPON_SEED_ROWS: Record<string, WeaponSeedRow> = {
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
  // Hearts
  'mending-charm': ['harp', 4, '0.2.4.7.4.2.....', 'A harp rolling the chord: the sound of a heart coming back.'],
  'life-vessel': ['strings', 4, '2---------------', 'One warm held note. More hearts, more warmth.'],
  'life-link': ['choir', 4, '4-------2-------', 'A choir that answers when you are hurt.'],
  'soul-harvest': ['theremin', 3, '0---4---7---4---', 'A ghostly theremin collecting what is left.'],
  'revenge-linker': ['brass', 3, '....0.0.....0.4.', 'Angry brass stabs on the off-beat.'],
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
  // 13 New Spatial, Board Craft & Gamble Weapons
  'card-lasso': ['banjo', 3, '0.2.4.7-4.2.0...', 'A twanging cowboy banjo swinging a wide rope loop.', { beat: '..x...x...x...x.', drum: 'shaker' }],
  'bowling-ball': ['brass', 2, '0...2...4...7---', 'Heavy bowling roll ending in a crisp strike crash.', { beat: '............x...', drum: 'timpani' }],
  'board-pendulum': ['musicbox', 4, '0...7...0...7...', 'A ticking clockwork pendulum swinging back and forth.', { beat: 'x.......o.......', drum: 'woodblock', drum2: 'woodblockLo' }],
  'long-shot': ['whistle', 4, '0---4---9-------', 'A clear distant spyglass whistle across the board.'],
  'bingo-card': ['toy', 6, '0.4.7.9-........', 'Cheerful bingo hall chimes popping into a jackpot.', { beat: 'x.x.x.x.........', drum: 'woodblock' }],
  'falling-tiles': ['marimba', 5, '9.7.4.2.0.......', 'Wooden blocks tumbling straight down a cascade.'],
  'trash-compactor': ['sub', 2, '4---2---0-------', 'Heavy steel crusher jaws clamping tight.', { beat: 'x...x...x...x...', drum: 'anvil' }],
  'giant-card': ['organ', 2, '0-------7-------', 'Colossal pipe organ chords shaking the whole table.', { beat: 'x.......x.......', drum: 'taiko' }],
  'paint-roller': ['harp', 5, '02479---7420....', 'Smooth wet paint glissando sweeping across neighbors.'],
  'neat-freak': ['kalimba', 6, '0.2.4.7.0.2.4.7.', 'Crisp tidy kalimba notes lined up in neat rows.'],
  'polar-opposites': ['theremin', 5, '0---9---0---9---', 'Opposite magnetic poles leaping across the octave.'],
  'keystone-crown': ['vibes', 4, '0---4---7---9---', 'Warm royal vibraphone spotlighting the hub card.'],
  'golden-goose': ['steel', 6, '4.7.9.7.4.7.9---', 'Playful golden steel-pan chimes hatching fresh shine.'],
};

/** ITU-R BS.1770-4 stereo K-weighted LUFS calibrated sting gains across all 60 Armory weapons. */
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
  'seeker-lens': 1.55, 'crystal-orb': 1.17, 'fortunes-favor': 1.27, 'fortunes-blessing': 1.3,
  'chrono-shard': 1.15, 'time-drop': 1.25, 'temporal-rift': 1.9, 'catalyst-prism': 1.33,
  'encore-mask': 1.6, 'echo-stone': 1.44, 'chain-reaction': 1.93, 'cascade-core': 1.12,
  connector: 1.14, 'web-weaver': 1.31, 'neural-network': 1.51, 'echo-chamber': 0.69,
  'card-lasso': 1.72, 'bowling-ball': 0.53, 'board-pendulum': 1.31, 'long-shot': 0.74,
  'bingo-card': 1.25, 'falling-tiles': 0.93, 'trash-compactor': 0.62, 'giant-card': 0.49,
  'paint-roller': 1.24, 'neat-freak': 1.15, 'polar-opposites': 0.72, 'keystone-crown': 1.4,
  'golden-goose': 1.16,
};

const DEFAULT_WEAPONS: Record<string, WeaponVoiceConfig> = Object.fromEntries(
  Object.entries(WEAPON_SEED_ROWS).map(([id, [inst, octave, riff, why, extra]]) => [
    id,
    {
      enabled: true, riffEnabled: true, stingEnabled: true, drumEnabled: true,
      gain: WEAPON_CALIBRATED_GAINS[id] ?? 1, inst, octave, pan: seatOf(id), riff,
      beat: extra?.beat ?? '................', drum: extra?.drum ?? '', drum2: extra?.drum2 ?? '', why,
    },
  ])
);

const CUE_TIER_GROUPS: Record<SfxTier, readonly CueName[]> = {
  S: ['slowMoDefeat', 'foeDefeated', 'perfectParry', 'hurt', 'foeStrike', 'parryWarn', 'killCamRiser', 'killCamShatter'],
  A: ['parry', 'evoAlmost', 'blast', 'mistake', 'levelUp', 'star', 'rankSeal', 'friendRescued', 'bigHit', 'wave', 'toll', 'trapSprung', 'storyClimax', 'cardReveal'],
  B: [
    'heal', 'coins', 'foeRegen', 'foeMove', 'foeDud', 'foeHide', 'foeFuse', 'foeShuffle', 'foeSteal', 'foeGrowl',
    'fire', 'hint', 'timeGain', 'nineLives', 'hotStreak', 'grudge', 'shield', 'patience', 'freeze', 'redeal',
    'scoop', 'fetch', 'phew', 'ding', 'laser', 'ricochet', 'doubled', 'charged', 'warDrum', 'clarity',
    'clarityEnd', 'pinata', 'pinataBreak', 'link', 'linkBurst', 'linksSnapped', 'purity', 'rainbow', 'boonGain', 'catalyst', 'evoCharge',
    'trapSet', 'trapDefused', 'burn', 'overkill', 'streakLost', 'sour', 'register', 'starSwoosh', 'coinRoll',
    'weaponGet', 'multStep', 'multSlam', 'keyFound',
  ],
  C: ['tap', 'back', 'armed', 'twinkle', 'evoProgress', 'evoEnd', 'reelSpin', 'reelStop'],
};

export const DEFAULT_CUE_TIERS: Record<CueName, SfxTier> = Object.fromEntries(
  (Object.entries(CUE_TIER_GROUPS) as [SfxTier, readonly CueName[]][]).flatMap(([t, names]) => names.map((n) => [n, t]))
) as Record<CueName, SfxTier>;

export const DEFAULT_IMMEDIATE_CUE_SET: ReadonlySet<CueName> = new Set<CueName>([
  'tap', 'back', 'slowMoDefeat', 'star', 'starSwoosh', 'rankSeal', 'storyClimax', 'keyFound', 'friendRescued',
  'mistake', 'hurt', 'parryWarn', 'parry', 'perfectParry', 'foeStrike', 'hint',
  'multStep', 'multSlam', 'register', 'weaponGet', 'reelSpin', 'reelStop', 'killCamRiser', 'killCamShatter',
]);

/** ITU-R BS.1770-4 stereo K-weighted LUFS calibrated per-cue gains (Tier S -13 > A -16.5 > B -22.5 > C -29.5 LUFS). */
export const CUE_CALIBRATED_GAINS: Readonly<Record<CueName, number>> = {
  slowMoDefeat: 0.53, foeDefeated: 0.98, perfectParry: 0.96, hurt: 0.94, foeStrike: 0.51, parryWarn: 1.95, killCamRiser: 0.35, killCamShatter: 0.52,
  parry: 1.01, evoAlmost: 1.95, blast: 1.02, mistake: 1.63, levelUp: 1.63, star: 0.45, rankSeal: 0.67, friendRescued: 0.83, bigHit: 0.46, wave: 0.42, toll: 1.54, trapSprung: 1.05, storyClimax: 0.9, cardReveal: 0.92,
  heal: 1.37, coins: 1.95, foeRegen: 1.21, foeMove: 1.59, foeDud: 0.53, foeHide: 1.56, foeFuse: 1.28, foeShuffle: 1.51, foeSteal: 1.22, foeGrowl: 1.77, fire: 1.95, hint: 1.68, timeGain: 1.18,
  nineLives: 0.75, hotStreak: 1.87, grudge: 1.92, shield: 0.44, patience: 1.38, freeze: 1.42, redeal: 1.11, scoop: 0.71, fetch: 1.63, phew: 1.02, ding: 1.95, laser: 1.69, ricochet: 1.64, doubled: 1.1, charged: 1.76,
  warDrum: 0.25, clarity: 1.58, clarityEnd: 1.95, pinata: 1.95, pinataBreak: 1.16, link: 1.43, linkBurst: 1.15, linksSnapped: 0.92, purity: 0.74, rainbow: 1.09, boonGain: 0.84, catalyst: 0.84, evoCharge: 1.88, trapSet: 1.45, trapDefused: 1.15, burn: 0.86,
  overkill: 1.11, streakLost: 1.95, sour: 1.46, register: 0.99, starSwoosh: 1.23, coinRoll: 0.88, weaponGet: 1.72, multStep: 1.91, multSlam: 0.25, keyFound: 0.96,
  tap: 1.95, back: 1.83, armed: 1.95, twinkle: 1.59, evoProgress: 1.41, evoEnd: 1.71, reelSpin: 0.89, reelStop: 0.64,
};

const DEFAULT_CUES = Object.fromEntries(
  (Object.keys(DEFAULT_CUE_TIERS) as CueName[]).map((name) => [
    name,
    {
      enabled: true, gain: CUE_CALIBRATED_GAINS[name] ?? 1, tier: DEFAULT_CUE_TIERS[name],
      immediate: DEFAULT_IMMEDIATE_CUE_SET.has(name), space: 'default' as const,
      pitchShift: 0, speedScale: 1, duckMusicScale: 1, duckSfxScale: 1,
    },
  ])
) as Record<CueName, CueConfig>;

export const LEGACY_SFX_NAMES: readonly LegacySfxName[] = [
  'click', 'deselect', 'match', 'invalid', 'heart', 'hint', 'coin',
  'explosion', 'laser', 'ricochet', 'deal', 'confirm', 'back', 'gameOver',
  'hit', 'rainbow', 'hurt', 'levelup', 'star1', 'star2', 'star3', 'unlock',
  'foeDefeated', 'wave', 'tick', 'victory', 'whoosh', 'freeze',
];

const on = (gain = 1): LayerToggleConfig => ({ enabled: true, gain });

const DEFAULT_LEGACY_SFX = Object.fromEntries(
  LEGACY_SFX_NAMES.map((name) => [name, on()])
) as Record<LegacySfxName, LayerToggleConfig>;

const makeDrum = (partial: Partial<DrumConfig>): DrumConfig => ({
  enabled: true, gain: 1, pitchStart: 0, pitchEnd: 0, toneDecay: 0.1, toneVol: 0,
  noiseVol: 0, noiseDur: 0.05, noiseFilter: 3000, noiseSweepTo: 0,
  noiseType: 'bandpass', noiseShort: false, fmRatio: 0, fmIndex: 0, fmDecay: 0.02, space: 'default',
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

const arr = (
  bpm: number, mode: ModeName, worldColour: InstrumentId, leadDuty: Duty, leadOctave: number,
  leadVibrato: number, leadVol: number, bass: string, drums: string, arp: boolean, arpDuty: Duty,
  sectionB: 'calm' | 'battle', style: ArrangementStyle
): ArrangementConfig => ({
  enabled: true, bpm, key: 0, mode, worldColour, leadDuty, leadOctave, leadVibrato, leadVol,
  bass, bassOctave: 2, drums, arp, arpDuty, useB: true, sectionB, style,
});

const fv = (pan: number, primaryInst: InstrumentId, secondary: InstrumentId | DrumId): FighterVoiceConfig => ({
  enabled: true, gain: 1, pan, primaryInst, secondary,
});

const amb = (
  label: string, filterType: BiquadFilterType, filterHz: number, filterQ: number,
  lfoHz: number, lfoDepth: number, gain: number, crackle = false
): AmbienceProfileConfig => ({
  enabled: true, label, filterType, filterHz, filterQ, lfoHz, lfoDepth, gain, crackle, crackleGain: 0.45, crackleHz: 2800,
});

export const FACTORY_AUDIO_CONFIG: AudioConfig = {
  schemaVersion: AUDIO_CONFIG_SCHEMA_VERSION,
  soundtrack: {
    activeSong: 'classic', dynamicPitchShift: false, sidechainDepth: 1.0, overworldLightSnare: true,
    songOverrides: {
      'velvet-guillotine': { gain: 1.16, bpmScale: 1 }, 'cloudline-drift': { gain: 1.03, bpmScale: 1 },
      'redline-interceptor': { gain: 1.01, bpmScale: 1 }, 'sunset-boulevard': { gain: 1.24, bpmScale: 1 },
      'orbital-drift': { gain: 1.1, bpmScale: 1 }, classic: { gain: 1, bpmScale: 1 },
    },
  },
  volumes: { master: 1, music: 1, sfx: 1, ambience: 1 },
  buses: {
    musicBusGain: 0.32, sfxBusGain: 0.6, ambienceBusGain: 0.1,
    sfxTierGains: { S: 1.0, A: 0.82, B: 0.68, C: 0.48 },
    maxVoices: 56, maxOscFreqHz: 4200, foldFreqHz: 2600,
  },
  master: {
    gain: 0.88, hpfHz: 70, hpfQ: 0.707, presenceHz: 4000, presenceQ: 0.9, presenceGainDb: -3, lpfHz: 10500,
    limiterThreshold: -6, limiterKnee: 2, limiterRatio: 20, limiterAttack: 0.001, limiterRelease: 0.09, softClipDrive: 1.15,
  },
  musicBalance: { pocketHz: 2900, pocketQ: 1.0, pocketGainDb: -2.5, chipLeadLpfHz: 4200, chipLeadTame: 0.72, leadStackDuck: 0.45 },
  space: {
    hallSeconds: 1.7, hallOutGain: 0.7, sfxRoomSeconds: 0.35, sfxRoomOutGain: 0.45,
    sfxRoomSendScale: 0.18, sfxHallSendScale: 0.38, musicEchoFeedback: 0.36, musicEchoFilterHz: 3200, musicEchoSteps: 3,
    musicSends: { dry: [0, 0], room: [0.16, 0], hall: [0.42, 0.06], echo: [0.2, 0.34] },
  },
  ducking: { musicDuckScale: 1, musicDuckReleaseScale: 1, sfxDuckScale: 1, sfxDuckReleaseScale: 1, ambienceDuckScale: 1 },
  musicLayers: {
    layers: {
      lead: on(1), worldColour: on(1.36), counter: on(1), bass: on(0.89), subBass: on(1.75),
      arp: on(1.75), pad: on(0.9), drums: on(0.98), weaponRiffs: on(0.68), evolutionLayer: on(0.69),
    },
    riffVol: 1.2, riffHeat: 0.8,
    evolutionGrooves: { fourFloor: 'k.h.kcohk.h.kcoh', gallop: 'k.hkk.hks.hkk.hk', breakbeat: 'k.h.s.hk.kh.s.hh', march: 'k.ssk.s.k.ssksss' },
    loungeDrums: 'k...h..hs...h..h',
  },
  director: {
    clockShare: 0.25, clockSeconds: 20, racingSeconds: 8, finisherHp: 0.2,
    idleStartMs: 10000, idleThinMs: 16000, idleQuietMs: 34000, idleLeadFloor: 0.35, idleFilterFloorHz: 9500,
    evolutionFadeMs: 5000, comboTempo: 0.02, comboTempoCap: 0.1, maxTempo: 1.18, idlePatiencePerTrait: 0.4,
    darkLeadArrangements: ['woods', 'boss', 'story'],
  },
  statuses: {
    heartbeat: on(), lastHeartMuffle: true, lastHeartDarkMode: true,
    clockTick: on(), clockRace: on(), finisherRoll: on(), frozen: on(),
    idleFade: true, lounge: true, pauseMuffle: true, evolutionLift: true, alertCap: 2,
    alerts: { bombSoon: on(1.25), fuseHot: on(), potatoSoon: on(), thornSoon: on(), glassLow: on(), cursed: on() },
  },
  arrangements: {
    title: arr(96, 'ionian', 'kalimba', 0.5, 0, 0.005, 0.53, 'R-------5-------', '................', false, 0.25, 'calm', 'title'),
    story: arr(88, 'aeolian', 'celesta', 0.5, 0, 0.006, 0.66, 'R-----------5---', '................', false, 0.25, 'calm', 'story'),
    camp: arr(98, 'ionian', 'harp', 0.5, 0, 0.004, 0.63, 'R...5...R...5...', '....h.......h...', false, 0.25, 'calm', 'camp'),
    map: arr(108, 'ionian', 'celesta', 0.5, 0, 0.004, 0.38, 'R...5...R...5.8.', 'k...h...s...h...', false, 0.125, 'calm', 'map'),
    meadow: arr(118, 'ionian', 'glock', 0.5, 0, 0.003, 0.37, 'R..R5...R..R5.8.', 'k.h.s.h.k.h.s.h.', false, 0.125, 'battle', 'battle'),
    woods: arr(122, 'dorian', 'flute', 0.25, 0, 0.008, 0.61, 'R..R5...8..5..3.', 'k.h...h.s.h...h.', true, 0.125, 'battle', 'battle'),
    canyon: arr(128, 'mixolydian', 'banjo', 0.125, 0, 0.004, 0.93, 'R.R.8.R.R.R.8.5.', 'k.h.s.hkk.h.s.hh', false, 0.25, 'battle', 'battle'),
    peaks: arr(124, 'lydian', 'celesta', 0.5, 12, 0.006, 0.46, 'R-------5-------', 'k.....h.s.....h.', true, 0.25, 'battle', 'battle'),
    summit: arr(136, 'mixolydian', 'celesta', 0.25, 0, 0.004, 0.62, 'R.R85.R.R.R85.78', 'k.hks.h.k.hks.oh', true, 0.125, 'battle', 'battle'),
    boss: arr(148, 'aeolian', 'brass', 0.125, 0, 0.002, 0.93, 'RR8RRR8RRR8R5585', 'khshkhshkkshkhss', true, 0.125, 'battle', 'battle'),
  },
  melodies: {
    introPickup: '. . . . G4 - B4 - D5 - G5 - B5 - D6 -',
    theme: [
      'E5 - G5 - C6 - - - B5 - G5 - E5 - - -', 'A5 - - - G5 - E5 - C5 - D5 - E5 - - -',
      'F5 - A5 - C6 - A5 - G5 - F5 - E5 - D5 -', 'D5 - - - G5 - - - B4 - D5 - G5 - - -',
      'E5 - G5 - C6 - - - D6 - C6 - B5 - G5 -', 'A5 - - - C6 - A5 - E5 - - - G5 - - -',
      'F5 - E5 - F5 - A5 - G5 - F5 - E5 - D5 -', 'D5 - E5 - G5 - B4 - D5 - - - - - . .',
    ].join(' | '),
    themeB: [
      'C5 - - - E5 - - - G5 - - - E5 - - -', 'A4 - - - C5 - - - E5 - - - C5 - - -',
      'F4 - - - A4 - - - C5 - - - A4 - - -', 'G4 - - - B4 - - - D5 - - - G5 - - -',
      'C5 - E5 - G5 - E5 - C5 - E5 - G5 - - -', 'A4 - C5 - E5 - C5 - A4 - C5 - E5 - - -',
      'F4 - A4 - C5 - F5 - E5 - D5 - C5 - B4 -', 'G4 - - - - - - - . . . . . . . .',
    ].join(' | '),
    themeBattleB: [
      'G5 - . E5 G5 - A5 - G5 - . E5 C5 - - -', 'A5 - . G5 A5 - C6 - A5 - . E5 A4 - C5 -',
      'F5 - . A5 C6 - A5 - G5 - . F5 E5 - D5 -', 'G5 - . F5 G5 - B5 - D6 - - - G5 - . .',
      'C6 - . B5 C6 - D6 - E6 - . D6 C6 - G5 -', 'A5 - . C6 E6 - D6 - C6 - . A5 G5 - E5 -',
      'F5 - A5 - C6 - D6 - C6 - A5 - G5 - F5 -', 'G5 - A5 - B5 - D6 - G5 - - - . . . .',
    ].join(' | '),
  },
  weapons: DEFAULT_WEAPONS,
  evolutions: { enabled: true, fanfareGain: 1, layerGain: 1, overrides: {} },
  payouts: { enabled: true, tierGains: [0.56, 0.79, 1.0, 1.12], hitSizes: [10, 25, 50], jackpotChain: 5, maxChain: 12, soundAfterPictureMs: 16 },
  cues: DEFAULT_CUES,
  legacySfx: DEFAULT_LEGACY_SFX,
  fighters: {
    enabled: true, cooldownMs: 1800,
    voices: {
      'Orange Tabby': fv(-0.22, 'flute', 'whistle'), 'Sly Fox': fv(0.24, 'clav', 'banjo'),
      Panda: fv(-0.18, 'horn', 'brassStab'), 'Emperor Penguin': fv(0.2, 'celesta', 'glass'),
      Corgi: fv(-0.25, 'marimba', 'woodblock'), Axolotl: fv(0.22, 'vibes', 'woodblockLo'),
      'Cairn Turtle': fv(-0.2, 'sub', 'taiko'), 'Ember Tiger': fv(0.22, 'brass', 'crackle'),
      'Plump Pig': fv(-0.24, 'kalimba', 'glock'), 'Bandit Raccoon': fv(0.25, 'accordion', 'pizz'),
      'Crafty Platypus': fv(-0.21, 'theremin', 'harp'), 'Chill Capybara': fv(0.21, 'saw', 'bell'),
      'Sleepy Sloth': fv(-0.23, 'pluck', 'rim'), 'March Hare': fv(0.23, 'toy', 'tick'),
      Monkey: fv(-0.22, 'steel', 'tom'),
    },
  },
  instruments: DEFAULT_INSTRUMENT_PATCHES,
  drums: { voices: DEFAULT_DRUM_VOICES, oneShots: { riser: on(), downlifter: on(), subDrop: on() } },
  ambience: {
    enabled: true,
    profiles: {
      meadowAir: amb('Meadow Rustle', 'bandpass', 620, 0.9, 0.16, 0.22, 0.72),
      woodlandBreeze: amb('Woodland Breeze', 'bandpass', 460, 1.4, 0.12, 0.3, 0.78),
      campfire: amb('Campfire Crackle', 'lowpass', 320, 0.7, 0.24, 0.18, 0.7, true),
      mountainWind: amb('High-Altitude Wind', 'bandpass', 940, 2.1, 0.21, 0.34, 0.68),
    },
    biomeMap: {
      meadow: 'meadowAir', map: 'meadowAir', title: 'meadowAir',
      woods: 'woodlandBreeze', story: 'woodlandBreeze',
      camp: 'campfire', canyon: 'campfire',
      peaks: 'mountainWind', summit: 'mountainWind', boss: 'mountainWind',
    },
  },
};

export const AUDIO_CONFIG_SECTIONS: readonly AudioConfigSection[] = [
  'soundtrack', 'volumes', 'buses', 'master', 'musicBalance', 'space', 'ducking',
  'musicLayers', 'director', 'statuses', 'arrangements', 'melodies', 'weapons',
  'evolutions', 'payouts', 'cues', 'legacySfx', 'fighters', 'instruments', 'drums', 'ambience',
];
