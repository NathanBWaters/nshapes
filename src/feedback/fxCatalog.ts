/**
 * Live Visual FX & Sound FX Feedback Catalog
 * (60 Armory Weapon FX + 43 Board/Event FX, paired 1:1 with 60 Weapon SFX + 43 Board SFX).
 *
 * Pure TypeScript with zero React Native / MMKV imports so BOTH the in-app
 * Grading Deck (`FxFeedbackDeckScreen`) and the Node CLI (`npm run feedback:pull`)
 * share the exact same source of truth and VFX/SFX recipe snapshot diffing.
 */
import type { IconName } from '@/components/Icon';
import type { Weapon } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { PASSIVES } from '@/adventure/data/passives';
import { evolutionsForWeapon } from '@/adventure/data/weaponEvolutions';
import { WEAPON_ROLES, weaponRole } from '@/adventure/data/weaponRoles';
import {
  EVENT_DOPAMINE_PROFILES,
  PASSIVE_DOPAMINE_PROFILES,
} from '@/adventure/fx/dopamineMax/eventProfiles';
import type { WeaponVfxProfile } from '@/adventure/fx/dopamineMax/profileTypes';
import { resolveWeaponDopamineProfile } from '@/adventure/fx/dopamineMax/weaponProfiles';
import type { PassiveId, RunEventType } from '@/adventure/types';
import { FACTORY_AUDIO_CONFIG, SONG_CATALOG, SONG_IDS } from '@/audio/defaults';
import { classifyWeaponRole, SONG_PACKS, isSynthwaveSong } from '@/audio/songPacks';
import type { CueName, InstrumentId, SongId, WeaponRoleFamily } from '@/audio/types';
import {
  feedbackItemKey,
  type FxFeedbackTargetType,
  type SfxFeedbackTargetType,
} from './protocol';

export { SONG_CATALOG, SONG_IDS };

export type FxShowcaseKind = 'weapon' | 'event' | 'passive' | 'cascade';

/** Friendly pure-TS instrument display labels (mirrors INSTRUMENT_NAMES without importing audio runtime). */
const INST_LABELS: Record<InstrumentId, string> = {
  chip: 'Chip Lead',
  chipSoft: 'Soft Chip',
  bell: 'Bell',
  glock: 'Glockenspiel',
  celesta: 'Celesta',
  musicbox: 'Music Box',
  kalimba: 'Kalimba',
  marimba: 'Marimba',
  vibes: 'Vibraphone',
  steel: 'Steel Drum',
  pluck: 'Pluck',
  harp: 'Harp',
  pizz: 'Pizzicato',
  banjo: 'Banjo',
  clav: 'Clavinet',
  brass: 'Brass',
  brassStab: 'Brass Stab',
  horn: 'War Horn',
  strings: 'Strings',
  choir: 'Choir',
  organ: 'Pipe Organ',
  glass: 'Glass Harmonica',
  flute: 'Flute',
  whistle: 'Whistle',
  accordion: 'Accordion',
  saw: 'Synth Saw',
  theremin: 'Theremin',
  sub: 'Sub Bass',
  toy: 'Toy Piano',
  junoPad: 'Juno Pad',
  synthBass: 'Synth Bass',
  fmBass: 'FM Bass',
  fuzzBass: 'Fuzz Bass',
  retroBrass: 'Retro Brass',
  funkGuitar: 'Funk Guitar',
  vocalChop: 'Vocal Chop',
  cosmicLead: 'Cosmic Lead',
  shredLead: 'Shred Lead',
  arpPluck: 'Arp Pluck',
};

export const instrumentLabel = (inst: InstrumentId): string => INST_LABELS[inst] ?? inst;

/** Pure-TS event -> cue lookup matching `EVENT_CUE` in `src/audio/fightAudio.ts`. */
const EVENT_CUE_MAP: Partial<Record<RunEventType, CueName | 'payout' | 'evoCutIn'>> = {
  hit: 'payout',
  rainbow: 'rainbow',
  surge_hit: 'payout',
  blast: 'blast',
  laser: 'laser',
  ricochet: 'ricochet',
  link_burst: 'link',
  echo: 'ding',
  fire: 'fire',
  pinata_break: 'pinataBreak',
  overkill: 'overkill',
  foe_defeated: 'foeDefeated',
  board_wipe: 'bigHit',
  holo_spawn: 'twinkle',
  slot_empower: 'warDrum',
  sticky_applied: 'pinata',
  sticky_stripped: 'pinataBreak',
  links_snapped: 'link',
  heal: 'heal',
  coins: 'coins',
  time_gain: 'timeGain',
  hint: 'hint',
  parry: 'parry',
  perfect_parry: 'perfectParry',
  evolution_start: 'evoCutIn',
  evolution_ascend: 'evoCharge',
  foe_strike: 'foeStrike',
  trap_placed: 'trapSet',
  trap_defused: 'trapDefused',
  trap_sprung: 'trapSprung',
  dud: 'foeDud',
  shuffle: 'foeShuffle',
  nine_lives: 'nineLives',
  hot_streak_hit: 'bigHit',
  freeze: 'freeze',
  redeal: 'redeal',
  storm_escalate: 'rainbow',
  viper_strike: 'hotStreak',
  cairn_shatter: 'pinataBreak',
  ladder_climb: 'purity',
  beat_hit: 'ding',
  monkey_crown: 'ricochet',
  empowered: 'warDrum',
};

export interface WeaponEvolutionAudioRef {
  id: string;
  slotLabel: 'A' | 'B' | 'C';
  name: string;
}

export interface FxAudioSpec {
  /** Base instrument voice (weapons only) */
  inst?: InstrumentId;
  instLabel?: string;
  octave?: number;
  riff?: string;
  /** Optional percussion layer on this weapon's band riff */
  drum?: string;
  drum2?: string;
  beat?: string;
  /** Synthwave ensemble role (determines song-specific timbre adaptation) */
  synthwaveRole?: WeaponRoleFamily;
  /** Primary combat cue fired by this weapon or board event */
  eventCue?: CueName | 'payout' | 'evoCutIn' | 'hyper-cascade';
  /** All 3 per-weapon evolution fanfare/theme references */
  evolutions?: readonly WeaponEvolutionAudioRef[];
  /** Human-readable description of what the player hears */
  why: string;
}

export interface FxShowcaseSpec {
  kind: FxShowcaseKind;
  category: string;
  /** Armory weapon ID when kind === 'weapon' (or companion belt weapon for events) */
  weaponId?: string;
  /** Primary RunEventType to trigger on the stand-in fight stage */
  eventType: RunEventType;
  /** Passive ID for fighter passive FX */
  passiveId?: PassiveId;
  /** Multi-event choreographed cascade preset */
  cascadeKey?: 'hyper-cascade' | 'fire-cascade';
  /** Board card slots [0..11] highlighted/destroyed during preview */
  slots: readonly number[];
  /** Representative numeric value (damage, coins, time, etc.) */
  amount?: number;
  /** Optional text payload passed on the sample RunEvent */
  eventText?: string;
  /** Whether previewing this beat should include ghost cards on `slots` */
  destroyCards?: boolean;
  /** Live Dopamine Max VFX profile powering this visualization */
  profile: WeaponVfxProfile;
  /** Complete Sound FX & musical voice breakdown for this weapon/event */
  audio: FxAudioSpec;
}

export interface FxFeedbackCatalogItem {
  key: string;
  targetType: FxFeedbackTargetType;
  targetId: string;
  name: string;
  subtitle: string;
  copyText: string;
  copySnapshot: string;
  icon: IconName;
  parentId?: string;
  parentName?: string;
  searchHaystack: string;
  weapon?: Weapon;
  fxSpec: FxShowcaseSpec;
}

export interface SfxFeedbackCatalogItem {
  key: string;
  targetType: SfxFeedbackTargetType;
  targetId: string;
  name: string;
  subtitle: string;
  copyText: string;
  copySnapshot: string;
  icon: IconName;
  parentId?: string;
  parentName?: string;
  searchHaystack: string;
  weapon?: Weapon;
  fxSpec: FxShowcaseSpec;
}

const roleLabel = (weaponId: string): string =>
  WEAPON_ROLES.find(r => r.id === weaponRole(weaponId))?.label ?? 'Weapon';

/** Describe how the active song adapts a weapon's voice (pure TS, safe in Node & UI). */
export function describeWeaponForSong(weaponId: string, songId: SongId): string {
  const meta = SONG_CATALOG[songId];
  const role = classifyWeaponRole(weaponId);
  if (isSynthwaveSong(songId)) {
    const pack = SONG_PACKS[songId];
    const style = pack.weaponStyles[role];
    return `${meta.title} (${meta.bpm} BPM · ${meta.keyLabel}): "${role}" role -> ${instrumentLabel(style.inst)} blend, LP ${pack.sfxPalette.cueLpHz}Hz`;
  }
  return `${meta.title}: Classic chiptune harmony & native weapon instrument`;
}

/** Pick the most authentic combat event type for a given Armory weapon's VFX profile. */
function defaultEventTypeForWeapon(weaponId: string, profile: WeaponVfxProfile): RunEventType {
  if (weaponId === 'pinata' || profile.destruction === 'pinata-confetti') return 'pinata_break';
  if (profile.destruction === 'prism-vaporise' || profile.signature === 'prism-beam') return 'laser';
  if (profile.destruction === 'pinball-ricochet' || profile.signature === 'ricochet-bolt') return 'ricochet';
  if (profile.destruction === 'inferno-char' || profile.signature === 'inferno-wave') return 'fire';
  if (profile.destruction === 'chain-yank' || profile.signature === 'chain-harpoon') return 'link_burst';
  if (profile.destruction === 'echo-ripple') return 'echo';
  if (profile.destruction === 'coin-mint') return 'coins';
  if (profile.destruction === 'chrono-rewind') return 'time_gain';
  if (profile.destruction === 'sonic-bass') return 'empowered';
  if (profile.destruction === 'shatter-blast' || profile.destruction === 'frost-shatter') return 'blast';
  return 'hit';
}

/** Pick clean, visually balanced card slot geometry matching each weapon's signature. */
function defaultSlotsForProfile(profile: WeaponVfxProfile, idx: number): readonly number[] {
  if (profile.signature === 'prism-beam') return [3, 4, 5];
  if (profile.signature === 'blast-crater') return [1, 3, 4, 7];
  if (profile.signature === 'ricochet-bolt' || profile.signature === 'sky-lightning') return [0, 5, 10];
  if (profile.signature === 'chain-harpoon') return [0, 4, 8];
  if (profile.signature === 'pinata-burst') return [4, 7];
  if (profile.signature === 'inferno-wave') return [4, 5, 7, 8];
  if (profile.signature === 'frost-nova') return [2, 5, 8];
  if (profile.signature === 'katana-slash') return [1, 4, 7];
  if (profile.signature === 'magnet-field') return [3, 4, 5];
  if (profile.signature === 'abyss-vortex') return [6, 7, 8];
  if (profile.signature === 'vine-lash') return [3, 6, 9];
  const col = idx % 3;
  return [col, col + 3, col + 6];
}

/**
 * Deterministic, compact VFX recipe summary stored in `copySnapshot`.
 * Any visual tweak to palette, destruction style, signature, tether, or particles
 * changes this string so `npm run feedback:pull` flags `[CHANGED IN REPO]`.
 */
export function formatVfxProfileSnapshot(profile: WeaponVfxProfile, extra?: string): string {
  const p = profile.particles;
  const particleShapes = p.secondary ? `${p.primary}+${p.secondary}` : p.primary;
  const intensity = profile.intensity !== undefined ? ` · int ${profile.intensity.toFixed(2)}` : '';
  const rainbow = profile.rainbow ? ' · rainbow' : '';
  const head = extra ? `${extra} | ` : '';
  return (
    `${head}Break: ${profile.destruction} | Sig: ${profile.signature} | Tether: ${profile.tether} | ` +
    `Particles: ${p.count}x ${particleShapes} (${p.pattern}, ${p.ttlMs}ms) | ` +
    `Colors: ${profile.primaryColor}/${profile.secondaryColor}${intensity}${rainbow}`
  );
}

/**
 * Deterministic, compact Sound FX recipe summary stored in `copySnapshot` for
 * `weapon_sfx` and `board_sfx` targets so `npm run feedback:pull` flags `[CHANGED IN REPO]`.
 */
export function formatSfxSpecSnapshot(audio: FxAudioSpec, title: string): string {
  const parts: string[] = [title];
  if (audio.inst) {
    parts.push(
      `Voice: ${audio.instLabel ?? audio.inst} (oct ${audio.octave ?? 4}, role: ${audio.synthwaveRole ?? 'kinetic'})`,
    );
  }
  if (audio.riff) parts.push(`Riff: ${audio.riff}`);
  if (audio.drum) {
    parts.push(`Drum: ${audio.drum}${audio.drum2 ? `+${audio.drum2}` : ''}${audio.beat ? ` (${audio.beat})` : ''}`);
  }
  if (audio.eventCue) parts.push(`Cue: ${audio.eventCue}`);
  if (audio.evolutions && audio.evolutions.length > 0) {
    parts.push(`Evos: ${audio.evolutions.map(e => `${e.slotLabel}:${e.name}`).join(', ')}`);
  }
  if (audio.why) parts.push(audio.why);
  return parts.join(' | ');
}

interface BoardFxDefinition {
  id: string;
  name: string;
  category: string;
  summary: string;
  icon: IconName;
  eventType: RunEventType;
  slots: readonly number[];
  amount?: number;
  eventText?: string;
  weaponId?: string;
  passiveId?: PassiveId;
  cascadeKey?: 'hyper-cascade' | 'fire-cascade';
  destroyCards?: boolean;
  profile?: WeaponVfxProfile;
  audioWhy?: string;
}

const BOARD_FX_DEFINITIONS: readonly BoardFxDefinition[] = [
  // ── Core Match, Mistakes & Cascades (9) ──────────────────────────────────
  {
    id: 'mistake',
    name: 'Wrong Match (X)',
    category: 'Core Cascades',
    summary: 'Invalid 3-card selection: full-card comic-inked crimson X stamp slams onto all 3 wrong cards with geometric sideways shake, red wash, and fighter flinch.',
    icon: 'lorc/cross-mark',
    eventType: 'mistake',
    slots: [0, 1, 4],
    profile: EVENT_DOPAMINE_PROFILES.mistake,
    audioWhy: 'Low dissonant error buzzer (`matchInvalid`) landing on the exact frame the 3rd invalid card stamps its crimson X.',
  },
  {
    id: 'hyper-cascade',
    name: 'Hyper-Cascade (8-Weapon Chain)',
    category: 'Core Cascades',
    summary: 'Full Vampire Survivors 8-beat chain: Rainbow Triad -> Blast -> Laser -> Ricochet -> Fire -> Piñata -> Coins -> Heal + Chain Fever rim pulse.',
    icon: 'lorc/bright-explosion',
    eventType: 'rainbow',
    cascadeKey: 'hyper-cascade',
    slots: [0, 4, 8],
    amount: 54,
    destroyCards: true,
    profile: EVENT_DOPAMINE_PROFILES.rainbow,
    audioWhy: 'Full 8-beat harmonized chain: Rainbow payout -> Blast -> Laser -> Ricochet -> Fire -> Piñata -> Coins -> Heal + weapon stings + cash register jackpot.',
  },
  {
    id: 'hit',
    name: 'Standard Set Hit',
    category: 'Core Cascades',
    summary: 'Lead 3-card Set match: Triad Resonance Web, thrown card arc to foe, impact starburst, and enemy flinch.',
    icon: 'lorc/crossed-swords',
    eventType: 'hit',
    slots: [0, 4, 8],
    amount: 16,
    destroyCards: true,
    audioWhy: 'Harmonized Set payout chime scaled by combo ladder and damage tier, snapped to active song chord.',
  },
  {
    id: 'rainbow',
    name: 'Rainbow Set Hit',
    category: 'Core Cascades',
    summary: 'All-different 3-card Rainbow Set: prismatic triad web, prism-beam burst, rainbow confetti, and ecstatic crit reaction.',
    icon: 'lorc/rainbow-star',
    eventType: 'rainbow',
    slots: [0, 4, 8],
    amount: 34,
    destroyCards: true,
    audioWhy: 'Shimmering ascending rainbow arpeggio harmonized to the active song key & mode.',
  },
  {
    id: 'surge_hit',
    name: 'Shading Surge Hit',
    category: 'Core Cascades',
    summary: 'High-multiplier Shading Surge crit: magenta/gold burst, chiaroscuro flash, and big hit callout.',
    icon: 'lorc/comet-spark',
    eventType: 'surge_hit',
    slots: [0, 4, 8],
    amount: 64,
    destroyCards: true,
    audioWhy: 'Tier-3 MEGA Set payout chord with sub punch and celebratory harmonic sparkle.',
  },
  {
    id: 'fire_cascade',
    name: 'Synchronous Fire Cascade',
    category: 'Core Cascades',
    summary: 'Two-wave burn spread across adjacent cards resolving synchronously within FX_BUDGET.',
    icon: 'lorc/fireball',
    eventType: 'fire',
    cascadeKey: 'fire-cascade',
    slots: [5, 9],
    amount: 16,
    weaponId: 'flint-spark',
    destroyCards: true,
    audioWhy: 'Set payout followed by crackling fire ignition cues + Flint Spark banjo stings.',
  },
  {
    id: 'board_wipe',
    name: 'Board Wipe Detonation',
    category: 'Core Cascades',
    summary: 'Full-board gold sweep + crater shatter across cleared slots with large combat shake.',
    icon: 'lorc/fire-ring',
    eventType: 'board_wipe',
    slots: [0, 1, 2, 3, 4, 5],
    amount: 48,
    destroyCards: true,
    audioWhy: 'Heavy bigHit detonation cue announcing full-board clear.',
  },
  {
    id: 'overkill',
    name: 'Overkill Gold Fountain',
    category: 'Core Cascades',
    summary: 'Excess finisher damage showers spinning gold coins from foe into the coin counter.',
    icon: 'lorc/crown-coin',
    eventType: 'overkill',
    slots: [4],
    amount: 14,
    audioWhy: 'Escalating golden overkill fanfare chime showering into coin clinks.',
  },
  {
    id: 'foe_defeated',
    name: 'Foe K.O. Finisher',
    category: 'Core Cascades',
    summary: 'Knockout burst + K.O. banner + celebratory sparks on enemy defeat.',
    icon: 'lorc/skull-crack',
    eventType: 'foe_defeated',
    slots: [4],
    amount: 80,
    audioWhy: 'Triumphant foeDefeated knockout resolution chord.',
  },

  // ── Core Board Mechanics (12) ────────────────────────────────────────────
  {
    id: 'blast',
    name: 'Blast Explosion',
    category: 'Board Mechanics',
    summary: 'Radial crater shockwave, shatter-blast card break, shard + smoke burst, and medium camera shake.',
    icon: 'lorc/bright-explosion',
    eventType: 'blast',
    slots: [1, 3, 4, 7],
    amount: 22,
    eventText: '4',
    weaponId: 'blast-powder',
    destroyCards: true,
  },
  {
    id: 'laser',
    name: 'Prismatic Laser Beam',
    category: 'Board Mechanics',
    summary: 'Row/column snap prism beam + rainbow vaporise card break + refractive prism triangles.',
    icon: 'lorc/laser-warning',
    eventType: 'laser',
    slots: [3, 4, 5],
    amount: 18,
    eventText: '3',
    weaponId: 'prismatic-ray',
    destroyCards: true,
  },
  {
    id: 'ricochet',
    name: 'Chaos Ricochet Bolts',
    category: 'Board Mechanics',
    summary: 'Pinball-ricochet card bounces connected by crackling golden/cyan lightning chains.',
    icon: 'lorc/lightning-branches',
    eventType: 'ricochet',
    slots: [0, 5, 10],
    amount: 15,
    eventText: '3',
    weaponId: 'chaos-shard',
    destroyCards: true,
  },
  {
    id: 'link_burst',
    name: 'Link Chain Burst',
    category: 'Board Mechanics',
    summary: 'Chain-harpoon yank ripping linked cards together with metallic chain-link particles.',
    icon: 'lorc/lightning-arc',
    eventType: 'link_burst',
    slots: [0, 4, 8],
    amount: 18,
    eventText: '3',
    weaponId: 'connector',
    destroyCards: true,
  },
  {
    id: 'echo',
    name: 'Echo Ripple',
    category: 'Board Mechanics',
    summary: 'Concentric violet echo-ripple rings duplicating card impact across the board.',
    icon: 'lorc/echo-ripples',
    eventType: 'echo',
    slots: [2, 5, 10],
    amount: 18,
    eventText: '3',
    weaponId: 'echo-stone',
    destroyCards: true,
  },
  {
    id: 'fire',
    name: 'Fire Ignition & Burn',
    category: 'Board Mechanics',
    summary: 'Inferno-char burn across board cards with rising ember sparks and heat wave.',
    icon: 'lorc/fireball',
    eventType: 'fire',
    slots: [4, 5, 7, 8],
    amount: 12,
    weaponId: 'flint-spark',
    destroyCards: true,
  },
  {
    id: 'pinata_break',
    name: 'Piñata Confetti Shatter',
    category: 'Board Mechanics',
    summary: 'Festive piñata pop exploding cards into colorful confetti, star4 bursts, and bonus damage.',
    icon: 'delapouite/party-popper',
    eventType: 'pinata_break',
    slots: [4, 7],
    amount: 32,
    weaponId: 'pinata',
    destroyCards: true,
  },
  {
    id: 'holo_spawn',
    name: 'Holo Card Spawn',
    category: 'Board Mechanics',
    summary: 'Iridescent crystalline shimmer marking a freshly spawned Holographic card.',
    icon: 'lorc/crystal-shine',
    eventType: 'holo_spawn',
    slots: [4],
  },
  {
    id: 'slot_empower',
    name: 'Board-Slot Empower',
    category: 'Board Mechanics',
    summary: 'Permanent board-slot power upgrade pulse highlighting the empowered grid tile.',
    icon: 'delapouite/sparkles',
    eventType: 'slot_empower',
    slots: [4, 7],
    amount: 2,
  },
  {
    id: 'sticky_applied',
    name: 'Sticky Web Applied',
    category: 'Board Mechanics',
    summary: 'Amber/tar sticky lock coating board cards for carry-over setups.',
    icon: 'lorc/cobweb',
    eventType: 'sticky_applied',
    slots: [1, 4],
  },
  {
    id: 'sticky_stripped',
    name: 'Sticky Unstuck Burst',
    category: 'Board Mechanics',
    summary: 'Snappy break burst clearing Sticky coating off cards for bonus payoff.',
    icon: 'lorc/broken-shield',
    eventType: 'sticky_stripped',
    slots: [1, 4],
    amount: 16,
    destroyCards: true,
  },
  {
    id: 'links_snapped',
    name: 'Links Snapped Discharge',
    category: 'Board Mechanics',
    summary: 'High-voltage snap detonating linked card pairs with medium shake.',
    icon: 'lorc/lightning-arc',
    eventType: 'links_snapped',
    slots: [2, 6, 10],
    amount: 26,
    destroyCards: true,
  },

  // ── Payouts, Parries & Evolutions (8) ────────────────────────────────────
  {
    id: 'heal',
    name: 'Heal Payout (+♥)',
    category: 'Payouts & Parries',
    summary: 'Emerald heart ribbon & petals flowing cleanly from board to the Hearts HUD.',
    icon: 'lorc/shining-heart',
    eventType: 'heal',
    slots: [4],
    amount: 1,
    weaponId: 'mending-charm',
  },
  {
    id: 'coins',
    name: 'Coins Payout (+¢)',
    category: 'Payouts & Parries',
    summary: 'Gold coin fountain arcing from matched cards straight into the Coin counter.',
    icon: 'lorc/crown-coin',
    eventType: 'coins',
    slots: [0, 4, 8],
    amount: 8,
    weaponId: 'fortunes-favor',
  },
  {
    id: 'time_gain',
    name: 'Time Gain (+s)',
    category: 'Payouts & Parries',
    summary: 'Blue chrono sand & spinning gears warping from board into the fight clock.',
    icon: 'lorc/stopwatch',
    eventType: 'time_gain',
    slots: [4],
    amount: 4,
    weaponId: 'time-drop',
  },
  {
    id: 'hint',
    name: 'Hint Orb (+hint)',
    category: 'Payouts & Parries',
    summary: 'Golden spotlight eye-glint orb delivering an extra hint charge to the Hint chip.',
    icon: 'lorc/light-bulb',
    eventType: 'hint',
    slots: [4],
    amount: 1,
  },
  {
    id: 'parry',
    name: 'Parry Block',
    category: 'Payouts & Parries',
    summary: 'Crisp teal shield sweep, fighter parry pose, counter spark to foe, and medium shake.',
    icon: 'lorc/checked-shield',
    eventType: 'parry',
    slots: [0, 4, 8],
    amount: 1.25,
  },
  {
    id: 'perfect_parry',
    name: 'Perfect Parry Stagger',
    category: 'Payouts & Parries',
    summary: 'Golden parry flash, chiaroscuro frame pop, fighter celebration, foe stagger, and large shake.',
    icon: 'lorc/shield-reflect',
    eventType: 'perfect_parry',
    slots: [0, 4, 8],
    amount: 1.5,
  },
  {
    id: 'evolution_start',
    name: 'Evolution Awakening Burst',
    category: 'Payouts & Parries',
    summary: 'Rainbow board sweep + violet awakening halo from the evolving weapon slot.',
    icon: 'lorc/crystal-shine',
    eventType: 'evolution_start',
    slots: [4],
    weaponId: 'blast-powder',
    eventText: 'blast-powder:cluster-charge',
    audioWhy: 'Full Evolution Awakening fanfare (`auditionEvolution`) harmonized to the active song.',
  },
  {
    id: 'evolution_ascend',
    name: 'Evolution Ascend (Tier Up)',
    category: 'Payouts & Parries',
    summary: 'Gold ascension burst and aura when an evolution climbs to a higher tier.',
    icon: 'delapouite/falling-star',
    eventType: 'evolution_ascend',
    slots: [4],
    amount: 2,
    eventText: 'ASCEND T2',
    weaponId: 'prismatic-ray',
  },

  // ── Foe Moves & Danger Clarity (6) ───────────────────────────────────────
  {
    id: 'foe_strike',
    name: 'Foe Strike Attack',
    category: 'Foe Danger',
    summary: 'Dark crimson orb from foe to hearts with clear enemy attack lunge (no self-flinch) and player hurt reaction.',
    icon: 'lorc/daemon-skull',
    eventType: 'foe_strike',
    slots: [],
    eventText: 'Strike',
  },
  {
    id: 'trap_placed',
    name: 'Foe Trap / Time Bomb Placed',
    category: 'Foe Danger',
    summary: 'Dark obsidian/crimson projectile landing on a board slot to plant a visible danger trap.',
    icon: 'lorc/time-bomb',
    eventType: 'trap_placed',
    slots: [6],
    eventText: 'bomb',
  },
  {
    id: 'trap_defused',
    name: 'Trap Defused Counter',
    category: 'Foe Danger',
    summary: 'Clean teal defusal sparkle flipping foe danger into counter damage back at the enemy.',
    icon: 'lorc/checked-shield',
    eventType: 'trap_defused',
    slots: [6],
    amount: 12,
    eventText: 'bomb',
  },
  {
    id: 'trap_sprung',
    name: 'Trap Sprung Penalty',
    category: 'Foe Danger',
    summary: 'Sour crimson detonation on the board slot + heart loss feedback.',
    icon: 'lorc/skull-crack',
    eventType: 'trap_sprung',
    slots: [6],
    amount: 1,
    eventText: 'bomb',
    destroyCards: true,
  },
  {
    id: 'dud',
    name: 'Foe Dud Corruption',
    category: 'Foe Danger',
    summary: 'Dark foe corruption puff slamming onto a board slot to turn it into a Dud.',
    icon: 'lorc/daemon-skull',
    eventType: 'dud',
    slots: [1],
  },
  {
    id: 'shuffle',
    name: 'Foe Board Shuffle',
    category: 'Foe Danger',
    summary: 'Dark crimson board-wide shuffle sweep signaling enemy interference.',
    icon: 'lorc/daemon-skull',
    eventType: 'shuffle',
    slots: [0, 4, 8],
  },

  // ── Signature Fighter Passive FX (9) ─────────────────────────────────────
  {
    id: 'passive:nine_lives',
    name: 'Nine Lives Save',
    category: 'Fighter Passives',
    summary: 'Orange Tabby death-defy: sacred teal & gold halo, rising hearts, and heal pulse.',
    icon: 'lorc/cat',
    eventType: 'nine_lives',
    passiveId: 'nine_lives',
    slots: [4],
    profile: PASSIVE_DOPAMINE_PROFILES.nine_lives,
  },
  {
    id: 'passive:hot_streak',
    name: 'Hot Streak Ignition',
    category: 'Fighter Passives',
    summary: 'Fiery streak payoff: inferno wave, rising embers, and crit spark into foe.',
    icon: 'lorc/fireball',
    eventType: 'hot_streak_hit',
    passiveId: 'hot_streak',
    slots: [0, 4, 8],
    amount: 1.5,
    profile: PASSIVE_DOPAMINE_PROFILES.hot_streak,
  },
  {
    id: 'passive:deep_freeze',
    name: 'Deep Freeze Nova',
    category: 'Fighter Passives',
    summary: 'Ice-blue frost sweep + crystalline snowflakes locking the fight timer.',
    icon: 'lorc/snowflake-1',
    eventType: 'freeze',
    passiveId: 'deep_freeze',
    slots: [2, 5, 8],
    profile: PASSIVE_DOPAMINE_PROFILES.deep_freeze,
  },
  {
    id: 'passive:zoomies',
    name: 'Zoomies Board Whirl',
    category: 'Fighter Passives',
    summary: 'Golden whirl sweep + swirling star4 & confetti particles on Corgi redeal.',
    icon: 'delapouite/jumping-dog',
    eventType: 'redeal',
    passiveId: 'zoomies',
    slots: [0, 4, 8],
    profile: PASSIVE_DOPAMINE_PROFILES.zoomies,
  },
  {
    id: 'passive:voltaic_storm',
    name: 'Voltaic Storm Surge',
    category: 'Fighter Passives',
    summary: 'Electric sky-lightning bolts + surge sweep driving Storm escalation.',
    icon: 'lorc/power-lightning',
    eventType: 'storm_escalate',
    passiveId: 'voltaic_storm',
    slots: [1, 4, 7],
    amount: 2,
    eventText: 'STORM T2! +10s',
    profile: PASSIVE_DOPAMINE_PROFILES.voltaic_storm,
  },
  {
    id: 'passive:coiled_ambush',
    name: 'Coiled Ambush Fang',
    category: 'Fighter Passives',
    summary: 'Emerald/gold diagonal katana slash + venom thorns striking foe.',
    icon: 'lorc/snake',
    eventType: 'viper_strike',
    passiveId: 'coiled_ambush',
    slots: [1, 4, 7],
    amount: 3,
    eventText: 'FANG 3!',
    profile: PASSIVE_DOPAMINE_PROFILES.coiled_ambush,
  },
  {
    id: 'passive:living_monument',
    name: 'Cairn Monument Shatter',
    category: 'Fighter Passives',
    summary: 'Heavy stone crater shatter + falling stone shards & carved runes.',
    icon: 'delapouite/stone-pile',
    eventType: 'cairn_shatter',
    passiveId: 'living_monument',
    slots: [3, 4, 5],
    amount: 36,
    eventText: 'MONUMENT SHATTER!',
    destroyCards: true,
    profile: PASSIVE_DOPAMINE_PROFILES.living_monument,
  },
  {
    id: 'passive:chromatic_ladder',
    name: 'Chromatic Ladder Climb',
    category: 'Fighter Passives',
    summary: 'Rainbow prism beam & star4 cascade climbing the color ladder.',
    icon: 'lorc/rainbow-star',
    eventType: 'ladder_climb',
    passiveId: 'chromatic_ladder',
    slots: [0, 4, 8],
    amount: 4,
    eventText: 'RUNG 4!',
    profile: PASSIVE_DOPAMINE_PROFILES.chromatic_ladder,
  },
  {
    id: 'passive:four_four_pocket',
    name: '4/4 Pocket Harmony',
    category: 'Fighter Passives',
    summary: 'Emerald/cyan musical notes + clock-warp rings pulsing on the beat.',
    icon: 'delapouite/metronome',
    eventType: 'beat_hit',
    passiveId: 'four_four_pocket',
    slots: [3, 4, 5],
    amount: 4,
    eventText: 'HARMONY 4',
    profile: PASSIVE_DOPAMINE_PROFILES.four_four_pocket,
  },
  {
    id: 'passive:three_shell_finale',
    name: 'Shell Game Blind Chain',
    category: 'Fighter Passives',
    summary: 'Plum & gold mirror-fracture swirl rewarding consecutive face-down shell matches.',
    icon: 'lorc/drama-masks',
    eventType: 'shell_match',
    passiveId: 'three_shell_finale',
    slots: [1, 4, 7],
    amount: 2,
    eventText: '×1.60 (CHAIN 2)',
    profile: PASSIVE_DOPAMINE_PROFILES.three_shell_finale,
  },
  {
    id: 'passive:third_card_crown',
    name: 'Third-Card Crown (3×)',
    category: 'Fighter Passives',
    summary: 'Canopy amber & gold confetti crown burst crowning Monkey’s 3rd selected card at triple value.',
    icon: 'lorc/crown',
    eventType: 'monkey_crown',
    passiveId: 'third_card_crown',
    slots: [8],
    amount: 16,
    eventText: '3× CROWN!',
    profile: PASSIVE_DOPAMINE_PROFILES.third_card_crown,
  },
];

let cachedFxCatalog: readonly FxFeedbackCatalogItem[] | null = null;
let cachedFxByKey: ReadonlyMap<string, FxFeedbackCatalogItem> | null = null;
let cachedSfxCatalog: readonly SfxFeedbackCatalogItem[] | null = null;
let cachedSfxByKey: ReadonlyMap<string, SfxFeedbackCatalogItem> | null = null;

function buildWeaponAudioSpec(weaponId: string, eventType: RunEventType): FxAudioSpec {
  const voice = FACTORY_AUDIO_CONFIG.weapons[weaponId];
  const synthwaveRole = classifyWeaponRole(weaponId);
  const evos = evolutionsForWeapon(weaponId).map((e, i): WeaponEvolutionAudioRef => ({
    id: e.id,
    slotLabel: (['A', 'B', 'C'][i] ?? 'A') as 'A' | 'B' | 'C',
    name: e.name,
  }));
  const eventCue = EVENT_CUE_MAP[eventType];
  return {
    inst: voice?.inst,
    instLabel: voice ? instrumentLabel(voice.inst) : undefined,
    octave: voice?.octave,
    riff: voice?.riff,
    drum: voice?.drum || undefined,
    drum2: voice?.drum2 || undefined,
    beat: voice?.drum || voice?.drum2 ? voice.beat : undefined,
    synthwaveRole,
    eventCue,
    evolutions: evos,
    why: voice?.why ?? 'Synthesized weapon voice harmonized to the active battle song.',
  };
}

function buildAllStudioCatalogs(): void {
  if (cachedFxCatalog && cachedSfxCatalog) return;
  const fxItems: FxFeedbackCatalogItem[] = [];
  const sfxItems: SfxFeedbackCatalogItem[] = [];

  // 1. All 60 Armory Weapon Visualizations (`weapon_fx`) & Sound FX (`weapon_sfx`)
  ALL_ARMORY_WEAPON_IDS.forEach((weaponId, idx) => {
    const w = getArmoryWeapon(weaponId);
    if (!w) return;
    const profile = resolveWeaponDopamineProfile(weaponId);
    const role = roleLabel(weaponId);
    const eventType = defaultEventTypeForWeapon(weaponId, profile);
    const slots = defaultSlotsForProfile(profile, idx);
    const audio = buildWeaponAudioSpec(weaponId, eventType);
    const fxSpec: FxShowcaseSpec = {
      kind: 'weapon',
      category: role,
      weaponId,
      eventType,
      slots,
      amount: 24,
      eventText: w.name,
      destroyCards: true,
      profile,
      audio,
    };

    const vfxSnapshot = formatVfxProfileSnapshot(profile, `${w.name} (${role})`);
    const sfxSnapshot = formatSfxSpecSnapshot(audio, `${w.name} SFX (${role})`);
    const sharedSearch = `${w.name} ${weaponId} ${role} ${profile.destruction} ${profile.signature} ${profile.tether} ${profile.particles.primary} ${profile.particles.secondary ?? ''} ${profile.particles.pattern} ${audio.inst ?? ''} ${audio.instLabel ?? ''} ${audio.drum ?? ''} ${audio.synthwaveRole ?? ''} ${audio.eventCue ?? ''} ${audio.why} ${w.description}`.toLowerCase();

    fxItems.push({
      key: feedbackItemKey('weapon_fx', weaponId),
      targetType: 'weapon_fx',
      targetId: weaponId,
      name: w.name,
      subtitle: `${role} · ${profile.destruction}`,
      copyText: w.description,
      copySnapshot: vfxSnapshot,
      icon: (w.icon as IconName) || 'lorc/crossed-swords',
      parentId: weaponId,
      parentName: w.name,
      searchHaystack: sharedSearch,
      weapon: w,
      fxSpec,
    });

    sfxItems.push({
      key: feedbackItemKey('weapon_sfx', weaponId),
      targetType: 'weapon_sfx',
      targetId: weaponId,
      name: w.name,
      subtitle: `${audio.instLabel ?? 'Synth'} · ${audio.synthwaveRole ?? role}${audio.drum ? ` + ${audio.drum}` : ''}`,
      copyText: audio.why,
      copySnapshot: sfxSnapshot,
      icon: (w.icon as IconName) || 'lorc/crossed-swords',
      parentId: weaponId,
      parentName: w.name,
      searchHaystack: sharedSearch,
      weapon: w,
      fxSpec,
    });
  });

  // 2. All 44 Board / Event / Cascade / Fighter Passive FX (`board_fx`) & Sound FX (`board_sfx`)
  for (const def of BOARD_FX_DEFINITIONS) {
    const profile =
      def.profile ??
      (def.passiveId ? PASSIVE_DOPAMINE_PROFILES[def.passiveId] : undefined) ??
      EVENT_DOPAMINE_PROFILES[def.eventType];
    const passiveMeta = def.passiveId ? PASSIVES[def.passiveId] : undefined;
    const eventCue = def.cascadeKey === 'hyper-cascade' ? 'hyper-cascade' : EVENT_CUE_MAP[def.eventType];
    const companionVoice = def.weaponId ? FACTORY_AUDIO_CONFIG.weapons[def.weaponId] : undefined;
    const audio: FxAudioSpec = {
      ...(companionVoice
        ? {
            inst: companionVoice.inst,
            instLabel: instrumentLabel(companionVoice.inst),
            octave: companionVoice.octave,
            riff: companionVoice.riff,
            drum: companionVoice.drum || undefined,
            synthwaveRole: classifyWeaponRole(def.weaponId!),
          }
        : {}),
      eventCue,
      why:
        def.audioWhy ??
        (eventCue
          ? `Plays "${eventCue}" combat cue${def.weaponId ? ` + ${def.weaponId} sting` : ''} harmonized to the active battle song.`
          : `Board FX sound synced to active song chord & BPM.`),
    };
    const kind: FxShowcaseKind = def.cascadeKey
      ? 'cascade'
      : def.passiveId
        ? 'passive'
        : 'event';
    const fxSpec: FxShowcaseSpec = {
      kind,
      category: def.category,
      weaponId: def.weaponId,
      eventType: def.eventType,
      passiveId: def.passiveId,
      cascadeKey: def.cascadeKey,
      slots: def.slots,
      amount: def.amount,
      eventText: def.eventText,
      destroyCards: def.destroyCards,
      profile,
      audio,
    };

    const vfxSnapshot = formatVfxProfileSnapshot(
      profile,
      `${def.category}: ${def.name} (${def.eventType})`,
    );
    const sfxSnapshot = formatSfxSpecSnapshot(
      audio,
      `${def.category} SFX: ${def.name} (${def.eventType})`,
    );
    const sharedSearch = `${def.name} ${def.id} ${def.category} ${def.eventType} ${def.summary} ${profile.destruction} ${profile.signature} ${profile.tether} ${profile.particles.primary} ${profile.particles.secondary ?? ''} ${eventCue ?? ''} ${audio.why}`.toLowerCase();

    fxItems.push({
      key: feedbackItemKey('board_fx', def.id),
      targetType: 'board_fx',
      targetId: def.id,
      name: def.name,
      subtitle: `${def.category} · ${profile.signature}`,
      copyText: passiveMeta ? `${def.summary} (${passiveMeta.text})` : def.summary,
      copySnapshot: vfxSnapshot,
      icon: def.icon,
      parentId: def.weaponId ?? def.passiveId,
      searchHaystack: sharedSearch,
      fxSpec,
    });

    sfxItems.push({
      key: feedbackItemKey('board_sfx', def.id),
      targetType: 'board_sfx',
      targetId: def.id,
      name: def.name,
      subtitle: `${def.category} · cue: ${eventCue ?? def.eventType}`,
      copyText: audio.why,
      copySnapshot: sfxSnapshot,
      icon: def.icon,
      parentId: def.weaponId ?? def.passiveId,
      searchHaystack: sharedSearch,
      fxSpec,
    });
  }

  cachedFxCatalog = fxItems;
  cachedFxByKey = new Map(fxItems.map(item => [item.key, item]));
  cachedSfxCatalog = sfxItems;
  cachedSfxByKey = new Map(sfxItems.map(item => [item.key, item]));
}

export function getFxFeedbackCatalog(): readonly FxFeedbackCatalogItem[] {
  buildAllStudioCatalogs();
  return cachedFxCatalog!;
}

export function getFxFeedbackCatalogByType(
  targetType: FxFeedbackTargetType,
): FxFeedbackCatalogItem[] {
  return getFxFeedbackCatalog().filter(item => item.targetType === targetType);
}

export function lookupFxFeedbackItem(
  targetType: FxFeedbackTargetType,
  targetId: string,
): FxFeedbackCatalogItem | undefined {
  buildAllStudioCatalogs();
  return cachedFxByKey?.get(feedbackItemKey(targetType, targetId));
}

export function getSfxFeedbackCatalog(): readonly SfxFeedbackCatalogItem[] {
  buildAllStudioCatalogs();
  return cachedSfxCatalog!;
}

export function getSfxFeedbackCatalogByType(
  targetType: SfxFeedbackTargetType,
): SfxFeedbackCatalogItem[] {
  return getSfxFeedbackCatalog().filter(item => item.targetType === targetType);
}

export function lookupSfxFeedbackItem(
  targetType: SfxFeedbackTargetType,
  targetId: string,
): SfxFeedbackCatalogItem | undefined {
  buildAllStudioCatalogs();
  return cachedSfxByKey?.get(feedbackItemKey(targetType, targetId));
}
