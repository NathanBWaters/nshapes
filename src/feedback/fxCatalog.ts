/**
 * Live Visual FX & Sound FX Feedback Catalog (Armory Weapon FX + Board/Event/Passive FX,
 * paired 1:1 with Weapon SFX + Board SFX). Pure TS with zero RN/MMKV imports.
 */
import type { IconName } from '@/components/Icon';
import type { Weapon } from '@/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { PARRY_RULES } from '@/adventure/data/parry';
import { PASSIVES } from '@/adventure/data/passives';
import { evolutionsForWeapon } from '@/adventure/data/weaponEvolutions';
import { WEAPON_ROLES, weaponRole } from '@/adventure/data/weaponRoles';
import { EVENT_DOPAMINE_PROFILES, PASSIVE_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/eventProfiles';
import type { WeaponVfxProfile } from '@/adventure/fx/dopamineMax/profileTypes';
import { resolveWeaponDopamineProfile } from '@/adventure/fx/dopamineMax/weaponProfiles';
import type { PassiveId, RunEventType } from '@/adventure/types';
import { FACTORY_AUDIO_CONFIG, SONG_CATALOG, SONG_IDS } from '@/audio/defaults';
import { classifyWeaponRole, SONG_PACKS } from '@/audio/songPacks';
import type { CueName, InstrumentId, SongId, WeaponRoleFamily } from '@/audio/types';
import { feedbackItemKey, type FxFeedbackTargetType, type SfxFeedbackTargetType } from './protocol';

export { SONG_CATALOG, SONG_IDS };
export type FxShowcaseKind = 'weapon' | 'event' | 'passive' | 'cascade';

const INST_LABELS: Record<InstrumentId, string> = {
  chip: 'Chip Lead', chipSoft: 'Soft Chip', bell: 'Bell', glock: 'Glockenspiel',
  celesta: 'Celesta', musicbox: 'Music Box', kalimba: 'Kalimba', marimba: 'Marimba',
  vibes: 'Vibraphone', steel: 'Steel Drum', pluck: 'Pluck', harp: 'Harp',
  pizz: 'Pizzicato', banjo: 'Banjo', clav: 'Clavinet', brass: 'Brass',
  brassStab: 'Brass Stab', horn: 'War Horn', strings: 'Strings', choir: 'Choir',
  organ: 'Pipe Organ', glass: 'Glass Harmonica', flute: 'Flute', whistle: 'Whistle',
  accordion: 'Accordion', saw: 'Synth Saw', theremin: 'Theremin', sub: 'Sub Bass',
  toy: 'Toy Piano', junoPad: 'Juno Pad', synthBass: 'Synth Bass', fmBass: 'FM Bass',
  fuzzBass: 'Fuzz Bass', retroBrass: 'Retro Brass', funkGuitar: 'Funk Guitar',
  vocalChop: 'Vocal Chop', cosmicLead: 'Cosmic Lead', shredLead: 'Shred Lead', arpPluck: 'Arp Pluck',
};
export const instrumentLabel = (inst: InstrumentId): string => INST_LABELS[inst] ?? inst;

const EVENT_CUE_MAP: Partial<Record<RunEventType, CueName | 'payout' | 'evoCutIn'>> = {
  hit: 'payout', mistake: 'mistake', rainbow: 'rainbow', surge_hit: 'payout', blast: 'blast', laser: 'laser',
  ricochet: 'ricochet', link_burst: 'link', echo: 'ding', fire: 'fire', pinata_break: 'pinataBreak',
  overkill: 'overkill', foe_defeated: 'foeDefeated', board_wipe: 'bigHit', holo_spawn: 'twinkle',
  slot_empower: 'warDrum', sticky_applied: 'pinata', sticky_stripped: 'pinataBreak', links_snapped: 'link',
  heal: 'heal', coins: 'coins', time_gain: 'timeGain', hint: 'hint', parry: 'parry',
  perfect_parry: 'perfectParry', evolution_start: 'evoCutIn', evolution_ascend: 'evoCharge',
  foe_strike: 'foeStrike', trap_placed: 'trapSet', trap_defused: 'trapDefused', trap_sprung: 'trapSprung',
  dud: 'foeDud', shuffle: 'foeShuffle', nine_lives: 'nineLives', hot_streak_hit: 'bigHit',
  freeze: 'freeze', redeal: 'redeal', storm_escalate: 'rainbow', viper_strike: 'hotStreak',
  cairn_shatter: 'pinataBreak', ladder_climb: 'purity', beat_hit: 'ding', shell_match: 'ding', monkey_crown: 'ricochet',
  last_stand: 'bigHit', empowered: 'warDrum',
};

export interface WeaponEvolutionAudioRef { id: string; slotLabel: 'A' | 'B' | 'C'; name: string }

export interface FxAudioSpec {
  inst?: InstrumentId; instLabel?: string; octave?: number; riff?: string;
  drum?: string; drum2?: string; beat?: string; synthwaveRole?: WeaponRoleFamily;
  eventCue?: CueName | 'payout' | 'evoCutIn' | 'hyper-cascade';
  evolutions?: readonly WeaponEvolutionAudioRef[]; why: string;
}

export interface FxShowcaseSpec {
  kind: FxShowcaseKind; category: string; weaponId?: string; eventType: RunEventType;
  passiveId?: PassiveId; cascadeKey?: 'hyper-cascade' | 'fire-cascade';
  slots: readonly number[]; amount?: number; eventText?: string; destroyCards?: boolean;
  profile: WeaponVfxProfile; audio: FxAudioSpec;
}

interface StudioFeedbackCatalogItem<TType extends FxFeedbackTargetType | SfxFeedbackTargetType> {
  key: string; targetType: TType; targetId: string; name: string; subtitle: string;
  copyText: string; copySnapshot: string; icon: IconName; parentId?: string;
  parentName?: string; searchHaystack: string; weapon?: Weapon; fxSpec: FxShowcaseSpec;
}
export type FxFeedbackCatalogItem = StudioFeedbackCatalogItem<FxFeedbackTargetType>;
export type SfxFeedbackCatalogItem = StudioFeedbackCatalogItem<SfxFeedbackTargetType>;

const roleLabel = (id: string): string => WEAPON_ROLES.find(r => r.id === weaponRole(id))?.label ?? 'Weapon';

export function describeWeaponForSong(weaponId: string, songId: SongId): string {
  const pack = SONG_PACKS[songId] ?? SONG_PACKS['cloudline-drift'];
  const meta = pack.meta;
  const role = classifyWeaponRole(weaponId);
  return `${meta.title} (${meta.bpm} BPM · ${meta.keyLabel}): "${role}" role -> ${instrumentLabel(pack.weaponStyles[role].inst)} blend, LP ${pack.sfxPalette.cueLpHz}Hz`;
}

const DESTRUCTION_EVENT: Partial<Record<WeaponVfxProfile['destruction'], RunEventType>> = {
  'pinata-confetti': 'pinata_break', 'prism-vaporise': 'laser', 'pinball-ricochet': 'ricochet',
  'inferno-char': 'fire', 'chain-yank': 'link_burst', 'echo-ripple': 'echo', 'coin-mint': 'coins',
  'chrono-rewind': 'time_gain', 'sonic-bass': 'empowered', 'shatter-blast': 'blast', 'frost-shatter': 'freeze',
};
const SIGNATURE_EVENT: Partial<Record<WeaponVfxProfile['signature'], RunEventType>> = {
  'prism-beam': 'laser', 'ricochet-bolt': 'ricochet', 'inferno-wave': 'fire', 'chain-harpoon': 'link_burst',
};
const WEAPON_EVENT_OVERRIDE: Readonly<Record<string, RunEventType>> = {
  pinata: 'pinata_break',
  'crystal-orb': 'freeze',
};
const SIGNATURE_SLOTS: Partial<Record<WeaponVfxProfile['signature'], readonly number[]>> = {
  'prism-beam': [3, 4, 5], 'blast-crater': [1, 3, 4, 7], 'ricochet-bolt': [0, 5, 10], 'sky-lightning': [0, 5, 10],
  'chain-harpoon': [0, 4, 8], 'pinata-burst': [4, 7], 'inferno-wave': [4, 5, 7, 8], 'frost-nova': [2, 5, 8],
  'katana-slash': [1, 4, 7], 'magnet-field': [3, 4, 5], 'abyss-vortex': [6, 7, 8], 'vine-lash': [3, 6, 9],
};

const defaultEventTypeForWeapon = (id: string, p: WeaponVfxProfile): RunEventType =>
  WEAPON_EVENT_OVERRIDE[id] ?? DESTRUCTION_EVENT[p.destruction] ?? SIGNATURE_EVENT[p.signature] ?? 'hit';

const defaultSlotsForProfile = (p: WeaponVfxProfile, idx: number): readonly number[] =>
  SIGNATURE_SLOTS[p.signature] ?? [idx % 3, (idx % 3) + 3, (idx % 3) + 6];

export function formatVfxProfileSnapshot(profile: WeaponVfxProfile, extra?: string): string {
  const p = profile.particles;
  const shapes = p.secondary ? `${p.primary}+${p.secondary}` : p.primary;
  const int = profile.intensity !== undefined ? ` · int ${profile.intensity.toFixed(2)}` : '';
  return `${extra ? `${extra} | ` : ''}Break: ${profile.destruction} | Sig: ${profile.signature} | Tether: ${profile.tether} | Particles: ${p.count}x ${shapes} (${p.pattern}, ${p.ttlMs}ms) | Colors: ${profile.primaryColor}/${profile.secondaryColor}${int}${profile.rainbow ? ' · rainbow' : ''}`;
}

export function formatSfxSpecSnapshot(audio: FxAudioSpec, title: string): string {
  const parts: string[] = [title];
  if (audio.inst) parts.push(`Voice: ${audio.instLabel ?? audio.inst} (oct ${audio.octave ?? 4}, role: ${audio.synthwaveRole ?? 'kinetic'})`);
  if (audio.riff) parts.push(`Riff: ${audio.riff}`);
  if (audio.drum) parts.push(`Drum: ${audio.drum}${audio.drum2 ? `+${audio.drum2}` : ''}${audio.beat ? ` (${audio.beat})` : ''}`);
  if (audio.eventCue) parts.push(`Cue: ${audio.eventCue}`);
  if (audio.evolutions?.length) parts.push(`Evos: ${audio.evolutions.map(e => `${e.slotLabel}:${e.name}`).join(', ')}`);
  if (audio.why) parts.push(audio.why);
  return parts.join(' | ');
}

interface BoardFxDef {
  id: string; name: string; category: string; summary: string; icon: IconName;
  eventType: RunEventType; slots: readonly number[]; amount?: number; eventText?: string;
  weaponId?: string; passiveId?: PassiveId; cascadeKey?: 'hyper-cascade' | 'fire-cascade';
  destroyCards?: boolean; audioWhy?: string;
}
type BoardFxOpts = Partial<Omit<BoardFxDef, 'name' | 'category' | 'summary' | 'icon' | 'eventType' | 'slots'>>;
type BoardFxTuple = readonly [RunEventType, string, IconName, readonly number[], string, BoardFxOpts?];

const fxGroup = (category: string, rows: readonly BoardFxTuple[]): BoardFxDef[] =>
  rows.map(([eventType, name, icon, slots, summary, opts]) => ({
    id: opts?.id ?? (opts?.passiveId ? `passive:${opts.passiveId}` : eventType),
    name, category, summary, icon, eventType, slots, ...opts,
  }));

const BOARD_FX_DEFINITIONS: readonly BoardFxDef[] = [
  ...fxGroup('Core Cascades', [
    ['mistake', 'Wrong Match (X)', 'lorc/cross-mark', [0, 1, 4], 'Invalid 3-card selection: full-card comic-inked crimson X stamp slams onto all 3 wrong cards with geometric sideways shake, red wash, and fighter flinch.', { audioWhy: 'Low dissonant error buzzer (`matchInvalid`) landing on the exact frame the 3rd invalid card stamps its crimson X.' }],
    ['rainbow', 'Hyper-Cascade (8-Weapon Chain)', 'lorc/bright-explosion', [0, 4, 8], 'Full Vampire Survivors 8-beat chain: Rainbow Triad -> Blast -> Laser -> Ricochet -> Fire -> Piñata -> Coins -> Heal + Chain Fever rim pulse.', { id: 'hyper-cascade', cascadeKey: 'hyper-cascade', amount: 54, destroyCards: true, audioWhy: 'Full 8-beat harmonized chain: Rainbow payout -> Blast -> Laser -> Ricochet -> Fire -> Piñata -> Coins -> Heal + weapon stings + cash register jackpot.' }],
    ['hit', 'Standard Set Hit', 'lorc/crossed-swords', [0, 4, 8], 'Lead 3-card Set match: Triad Resonance Web, thrown card arc to foe, impact starburst, and enemy flinch.', { amount: 16, destroyCards: true, audioWhy: 'Harmonized Set payout chime scaled by combo ladder and damage tier, snapped to active song chord.' }],
    ['rainbow', 'Rainbow Set Hit', 'lorc/rainbow-star', [0, 4, 8], 'All-different 3-card Rainbow Set: prismatic triad web, prism-beam burst, rainbow confetti, and ecstatic crit reaction.', { amount: 34, destroyCards: true, audioWhy: 'Shimmering ascending rainbow arpeggio harmonized to the active song key & mode.' }],
    ['surge_hit', 'Shading Surge Hit', 'lorc/comet-spark', [0, 4, 8], 'High-multiplier Shading Surge crit: magenta/gold burst, chiaroscuro flash, and big hit callout.', { amount: 64, destroyCards: true, audioWhy: 'Tier-3 MEGA Set payout chord with sub punch and celebratory harmonic sparkle.' }],
    ['fire', 'Synchronous Fire Cascade', 'lorc/fireball', [5, 9], 'Two-wave burn spread across adjacent cards resolving synchronously within FX_BUDGET.', { id: 'fire_cascade', cascadeKey: 'fire-cascade', amount: 16, weaponId: 'flint-spark', destroyCards: true, audioWhy: 'Set payout followed by crackling fire ignition cues + Flint Spark banjo stings.' }],
    ['board_wipe', 'Board Wipe Detonation', 'lorc/fire-ring', [0, 1, 2, 3, 4, 5], 'Full-board gold sweep + crater shatter across cleared slots with large combat shake.', { amount: 48, destroyCards: true, audioWhy: 'Heavy bigHit detonation cue announcing full-board clear.' }],
    ['overkill', 'Overkill Gold Fountain', 'lorc/crown-coin', [4], 'Excess finisher damage showers spinning gold coins from foe into the coin counter.', { amount: 14, audioWhy: 'Escalating golden overkill fanfare chime showering into coin clinks.' }],
    ['foe_defeated', 'Foe K.O. Finisher', 'lorc/skull-crack', [4], 'Knockout burst + K.O. banner + celebratory sparks on enemy defeat.', { amount: 80, audioWhy: 'Triumphant foeDefeated knockout resolution chord.' }],
  ]),
  ...fxGroup('Board Mechanics', [
    ['blast', 'Blast Explosion', 'lorc/bright-explosion', [1, 3, 4, 7], 'Radial crater shockwave, shatter-blast card break, shard + smoke burst, and medium camera shake.', { amount: 22, eventText: '4', weaponId: 'blast-powder', destroyCards: true }],
    ['laser', 'Prismatic Laser Beam', 'lorc/laser-warning', [3, 4, 5], 'Row/column snap prism beam + rainbow vaporise card break + refractive prism triangles.', { amount: 18, eventText: '3', weaponId: 'prismatic-ray', destroyCards: true }],
    ['ricochet', 'Chaos Ricochet Bolts', 'lorc/lightning-branches', [0, 5, 10], 'Pinball-ricochet card bounces connected by crackling golden/cyan lightning chains.', { amount: 15, eventText: '3', weaponId: 'chaos-shard', destroyCards: true }],
    ['link_burst', 'Link Chain Burst', 'lorc/lightning-arc', [0, 4, 8], 'Chain-harpoon yank ripping linked cards together with metallic chain-link particles.', { amount: 18, eventText: '3', weaponId: 'connector', destroyCards: true }],
    ['echo', 'Echo Ripple', 'lorc/echo-ripples', [2, 5, 10], 'Concentric violet echo-ripple rings duplicating card impact across the board.', { amount: 18, eventText: '3', weaponId: 'echo-stone', destroyCards: true }],
    ['fire', 'Fire Ignition & Burn', 'lorc/fireball', [4, 5, 7, 8], 'Inferno-char burn across board cards with rising ember sparks and heat wave.', { amount: 12, weaponId: 'flint-spark', destroyCards: true }],
    ['pinata_break', 'Piñata Confetti Shatter', 'delapouite/party-popper', [4, 7], 'Festive piñata pop exploding cards into colorful confetti, star4 bursts, and bonus damage.', { amount: 32, weaponId: 'pinata', destroyCards: true }],
    ['holo_spawn', 'Holo Card Spawn', 'lorc/crystal-shine', [4], 'Iridescent crystalline shimmer marking a freshly spawned Holographic card.'],
    ['slot_empower', 'Board-Slot Empower', 'delapouite/sparkles', [4, 7], 'Permanent board-slot power upgrade pulse highlighting the empowered grid tile.', { amount: 2 }],
    ['sticky_applied', 'Sticky Web Applied', 'lorc/cobweb', [1, 4], 'Amber/tar sticky lock coating board cards for carry-over setups.'],
    ['sticky_stripped', 'Sticky Unstuck Burst', 'lorc/broken-shield', [1, 4], 'Snappy break burst clearing Sticky coating off cards for bonus payoff.', { amount: 16, destroyCards: true }],
    ['links_snapped', 'Links Snapped Discharge', 'lorc/lightning-arc', [2, 6, 10], 'High-voltage snap detonating linked card pairs with medium shake.', { amount: 26, destroyCards: true }],
  ]),
  ...fxGroup('Payouts & Parries', [
    ['heal', 'Heal Payout (+♥)', 'lorc/shining-heart', [4], 'Emerald heart ribbon & petals flowing cleanly from board to the Hearts HUD.', { amount: 1, weaponId: 'mending-charm' }],
    ['coins', 'Coins Payout', 'lorc/crown-coin', [0, 4, 8], 'Gold coin fountain arcing from matched cards straight into the Coin counter.', { amount: 8, weaponId: 'fortunes-favor' }],
    ['time_gain', 'Time Gain (+s)', 'lorc/stopwatch', [4], 'Blue chrono sand & spinning gears warping from board into the fight clock.', { amount: 4, weaponId: 'time-drop' }],
    ['hint', 'Hint Orb (+hint)', 'lorc/light-bulb', [4], 'Golden spotlight eye-glint orb delivering an extra hint charge to the Hint chip.', { amount: 1 }],
    ['parry', 'Counter Shatter', 'lorc/checked-shield', [0, 4, 8], 'Crisp teal counter bar shatter, fighter parry pose, energy burst to foe, and medium shake.', { amount: PARRY_RULES.anyParryMult }],
    ['perfect_parry', 'Perfect Counter Explosion', 'lorc/shield-reflect', [0, 4, 8], 'Golden counter bar explosion, screen-wide shatter shards, fighter celebration, and heavy shake.', { amount: PARRY_RULES.perfectParryMult }],
    ['evolution_start', 'Evolution Awakening Burst', 'lorc/crystal-shine', [4], 'Rainbow board sweep + violet awakening halo from the evolving weapon slot.', { weaponId: 'blast-powder', eventText: 'blast-powder:cluster-charge', audioWhy: 'Full Evolution Awakening fanfare (`auditionEvolution`) harmonized to the active song.' }],
    ['evolution_ascend', 'Evolution Ascend (Tier Up)', 'delapouite/falling-star', [4], 'Gold ascension burst and aura when an evolution climbs to a higher tier.', { amount: 2, eventText: 'ASCEND T2', weaponId: 'prismatic-ray' }],
  ]),
  ...fxGroup('Foe Danger', [
    ['foe_strike', 'Foe Strike Attack', 'lorc/daemon-skull', [], 'Dark crimson orb from foe to hearts with clear enemy attack lunge (no self-flinch) and player hurt reaction.', { eventText: 'Strike' }],
    ['trap_placed', 'Foe Trap / Time Bomb Placed', 'lorc/time-bomb', [6], 'Dark obsidian/crimson projectile landing on a board slot to plant a visible danger trap.', { eventText: 'bomb' }],
    ['trap_defused', 'Trap Defused Counter', 'lorc/checked-shield', [6], 'Clean teal defusal sparkle flipping foe danger into counter damage back at the enemy.', { amount: 12, eventText: 'bomb' }],
    ['trap_sprung', 'Trap Sprung Penalty', 'lorc/skull-crack', [6], 'Sour crimson detonation on the board slot + heart loss feedback.', { amount: 1, eventText: 'bomb', destroyCards: true }],
    ['dud', 'Foe Dud Corruption', 'lorc/daemon-skull', [1], 'Dark foe corruption puff slamming onto a board slot to turn it into a Dud.'],
    ['shuffle', 'Foe Board Shuffle', 'lorc/daemon-skull', [0, 4, 8], 'Dark crimson board-wide shuffle sweep signaling enemy interference.'],
  ]),
  ...fxGroup('Fighter Passives', [
    ['nine_lives', 'Nine Lives Save', 'lorc/cat', [4], 'Orange Tabby death-defy: sacred teal & gold halo, rising hearts, and heal pulse.', { passiveId: 'nine_lives' }],
    ['hot_streak_hit', 'Hot Streak Ignition', 'lorc/fireball', [0, 4, 8], 'Fiery streak payoff: inferno wave, rising embers, and crit spark into foe.', { passiveId: 'hot_streak', amount: 1.5 }],
    ['last_stand', 'Last Stand (2× at 1♥)', 'lorc/fist', [0, 4, 8], 'Panda 1-heart overdrive: heavy fiery shockwave doubling all damage while on your final heart.', { passiveId: 'last_stand', eventText: '2× LAST STAND!' }],
    ['freeze', 'Deep Freeze Nova', 'lorc/snowflake-1', [2, 5, 8], 'Ice-blue frost sweep + crystalline snowflakes locking the fight timer.', { passiveId: 'deep_freeze' }],
    ['redeal', 'Zoomies Board Whirl', 'delapouite/jumping-dog', [0, 4, 8], 'Golden whirl sweep + swirling star4 & confetti particles on Corgi redeal.', { passiveId: 'zoomies' }],
    ['storm_escalate', 'Voltaic Storm Surge', 'lorc/power-lightning', [1, 4, 7], 'Electric sky-lightning bolts + surge sweep driving Storm escalation.', { passiveId: 'voltaic_storm', amount: 2, eventText: 'STORM T2! +7s' }],
    ['viper_strike', 'Coiled Ambush Fang', 'lorc/snake', [1, 4, 7], 'Emerald/gold diagonal katana slash + venom thorns striking foe.', { passiveId: 'coiled_ambush', amount: 3, eventText: 'FANG 3!' }],
    ['cairn_shatter', 'Turtle Spot Shatter', 'lorc/turtle', [4], 'Heavy shell shatter releasing 2× accumulated Turtle Spot damage.', { passiveId: 'living_monument', amount: 40, eventText: 'SHATTER! +40' }],
    ['ladder_climb', 'Chromatic Ladder Climb', 'lorc/rainbow-star', [0, 4, 8], 'Rainbow prism beam & star4 cascade climbing the color ladder.', { passiveId: 'chromatic_ladder', amount: 4, eventText: 'RUNG 4!' }],
    ['beat_hit', '4/4 Pocket Harmony', 'delapouite/metronome', [3, 4, 5], 'Emerald/cyan musical notes + clock-warp rings pulsing on the beat.', { passiveId: 'four_four_pocket', amount: 4, eventText: 'HARMONY 4' }],
    ['shell_match', 'Shell Game Blind Chain', 'lorc/drama-masks', [1, 4, 7], 'Plum & gold mirror-fracture swirl rewarding consecutive face-down shell matches.', { passiveId: 'three_shell_finale', amount: 2, eventText: '×1.60 (CHAIN 2)' }],
    ['monkey_crown', 'Third-Card Crown (3×)', 'lorc/crown', [8], 'Canopy amber & gold confetti crown burst crowning Monkey’s 3rd selected card at triple value.', { passiveId: 'third_card_crown', amount: 16, eventText: '3× CROWN!' }],
  ]),
];

let studioCache: {
  fx: readonly FxFeedbackCatalogItem[];
  fxByKey: ReadonlyMap<string, FxFeedbackCatalogItem>;
  sfx: readonly SfxFeedbackCatalogItem[];
  sfxByKey: ReadonlyMap<string, SfxFeedbackCatalogItem>;
} | null = null;

function ensureStudioCatalogs() {
  if (studioCache) return studioCache;
  const fx: FxFeedbackCatalogItem[] = [];
  const sfx: SfxFeedbackCatalogItem[] = [];

  const pushPair = (
    fxType: FxFeedbackTargetType, sfxType: SfxFeedbackTargetType,
    shared: Omit<FxFeedbackCatalogItem, 'key' | 'targetType' | 'subtitle' | 'copyText' | 'copySnapshot'>,
    vfxMeta: { subtitle: string; copyText: string; copySnapshot: string },
    sfxMeta: { subtitle: string; copyText: string; copySnapshot: string },
  ) => {
    fx.push({ ...shared, ...vfxMeta, key: feedbackItemKey(fxType, shared.targetId), targetType: fxType });
    sfx.push({ ...shared, ...sfxMeta, key: feedbackItemKey(sfxType, shared.targetId), targetType: sfxType });
  };

  ALL_ARMORY_WEAPON_IDS.forEach((weaponId, idx) => {
    const w = getArmoryWeapon(weaponId);
    if (!w) return;
    const profile = resolveWeaponDopamineProfile(weaponId);
    const role = roleLabel(weaponId);
    const eventType = defaultEventTypeForWeapon(weaponId, profile);
    const voice = FACTORY_AUDIO_CONFIG.weapons[weaponId];
    const audio: FxAudioSpec = {
      inst: voice?.inst, instLabel: voice ? instrumentLabel(voice.inst) : undefined,
      octave: voice?.octave, riff: voice?.riff, drum: voice?.drum || undefined, drum2: voice?.drum2 || undefined,
      beat: voice?.drum || voice?.drum2 ? voice.beat : undefined, synthwaveRole: classifyWeaponRole(weaponId),
      eventCue: EVENT_CUE_MAP[eventType],
      evolutions: evolutionsForWeapon(weaponId).map((e, i) => ({ id: e.id, slotLabel: (['A', 'B', 'C'][i] ?? 'A') as 'A' | 'B' | 'C', name: e.name })),
      why: voice?.why ?? 'Synthesized weapon voice harmonized to the active battle song.',
    };
    const fxSpec: FxShowcaseSpec = {
      kind: 'weapon', category: role, weaponId, eventType, slots: defaultSlotsForProfile(profile, idx),
      amount: 24, eventText: w.name, destroyCards: true, profile, audio,
    };
    pushPair(
      'weapon_fx', 'weapon_sfx',
      {
        targetId: weaponId, name: w.name, icon: (w.icon as IconName) || 'lorc/crossed-swords',
        parentId: weaponId, parentName: w.name, weapon: w, fxSpec,
        searchHaystack: `${w.name} ${weaponId} ${role} ${profile.destruction} ${profile.signature} ${profile.tether} ${profile.particles.primary} ${profile.particles.secondary ?? ''} ${profile.particles.pattern} ${audio.inst ?? ''} ${audio.instLabel ?? ''} ${audio.drum ?? ''} ${audio.synthwaveRole ?? ''} ${audio.eventCue ?? ''} ${audio.why} ${w.description}`.toLowerCase(),
      },
      { subtitle: `${role} · ${profile.destruction}`, copyText: w.description, copySnapshot: formatVfxProfileSnapshot(profile, `${w.name} (${role})`) },
      { subtitle: `${audio.instLabel ?? 'Synth'} · ${audio.synthwaveRole ?? role}${audio.drum ? ` + ${audio.drum}` : ''}`, copyText: audio.why, copySnapshot: formatSfxSpecSnapshot(audio, `${w.name} SFX (${role})`) },
    );
  });

  for (const def of BOARD_FX_DEFINITIONS) {
    const profile = (def.passiveId ? PASSIVE_DOPAMINE_PROFILES[def.passiveId] : undefined) ?? EVENT_DOPAMINE_PROFILES[def.eventType];
    const passiveMeta = def.passiveId ? PASSIVES[def.passiveId] : undefined;
    const eventCue = def.cascadeKey === 'hyper-cascade' ? 'hyper-cascade' : EVENT_CUE_MAP[def.eventType];
    const voice = def.weaponId ? FACTORY_AUDIO_CONFIG.weapons[def.weaponId] : undefined;
    const audio: FxAudioSpec = {
      ...(voice ? { inst: voice.inst, instLabel: instrumentLabel(voice.inst), octave: voice.octave, riff: voice.riff, drum: voice.drum || undefined, synthwaveRole: classifyWeaponRole(def.weaponId!) } : {}),
      eventCue,
      why: def.audioWhy ?? (eventCue ? `Plays "${eventCue}" combat cue${def.weaponId ? ` + ${def.weaponId} sting` : ''} harmonized to the active battle song.` : 'Board FX sound synced to active song chord & BPM.'),
    };
    const fxSpec: FxShowcaseSpec = {
      kind: def.cascadeKey ? 'cascade' : def.passiveId ? 'passive' : 'event',
      category: def.category, weaponId: def.weaponId, eventType: def.eventType, passiveId: def.passiveId,
      cascadeKey: def.cascadeKey, slots: def.slots, amount: def.amount, eventText: def.eventText,
      destroyCards: def.destroyCards, profile, audio,
    };
    pushPair(
      'board_fx', 'board_sfx',
      {
        targetId: def.id, name: def.name, icon: def.icon, parentId: def.weaponId ?? def.passiveId, fxSpec,
        searchHaystack: `${def.name} ${def.id} ${def.category} ${def.eventType} ${def.summary} ${profile.destruction} ${profile.signature} ${profile.tether} ${profile.particles.primary} ${profile.particles.secondary ?? ''} ${eventCue ?? ''} ${audio.why}`.toLowerCase(),
      },
      { subtitle: `${def.category} · ${profile.signature}`, copyText: passiveMeta ? `${def.summary} (${passiveMeta.text})` : def.summary, copySnapshot: formatVfxProfileSnapshot(profile, `${def.category}: ${def.name} (${def.eventType})`) },
      { subtitle: `${def.category} · cue: ${eventCue ?? def.eventType}`, copyText: audio.why, copySnapshot: formatSfxSpecSnapshot(audio, `${def.category} SFX: ${def.name} (${def.eventType})`) },
    );
  }

  studioCache = {
    fx, fxByKey: new Map(fx.map(i => [i.key, i])),
    sfx, sfxByKey: new Map(sfx.map(i => [i.key, i])),
  };
  return studioCache;
}

export const getFxFeedbackCatalog = (): readonly FxFeedbackCatalogItem[] => ensureStudioCatalogs().fx;
export const getFxFeedbackCatalogByType = (t: FxFeedbackTargetType): FxFeedbackCatalogItem[] => ensureStudioCatalogs().fx.filter(i => i.targetType === t);
export const lookupFxFeedbackItem = (t: FxFeedbackTargetType, id: string): FxFeedbackCatalogItem | undefined => ensureStudioCatalogs().fxByKey.get(feedbackItemKey(t, id));
export const getSfxFeedbackCatalog = (): readonly SfxFeedbackCatalogItem[] => ensureStudioCatalogs().sfx;
export const getSfxFeedbackCatalogByType = (t: SfxFeedbackTargetType): SfxFeedbackCatalogItem[] => ensureStudioCatalogs().sfx.filter(i => i.targetType === t);
export const lookupSfxFeedbackItem = (t: SfxFeedbackTargetType, id: string): SfxFeedbackCatalogItem | undefined => ensureStudioCatalogs().sfxByKey.get(feedbackItemKey(t, id));
