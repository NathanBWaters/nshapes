/**
 * Canonical Wardrobe Asset Distribution & Unlock Catalog for TrioEvo.
 * Single source of truth for all 191 free unlockable wardrobe assets (173 cosmetics, 10 eyes, 8 emotes).
 */
import type { IconName } from '@/components/Icon';
import { COSMETICS, COSMETICS_BY_ID, LIVING_ITEMS } from './cosmetics';
import { EYE_STYLES, EYE_STYLES_BY_ID } from './emotions';
import { EMOTES, getEmoteById } from './emotes';
import type { CosmeticItemDef, CosmeticSlot, EmoteDef, EyeStyleDef, EyeStyleId } from './types';

export type WardrobeAssetKind = 'cosmetic' | 'eye' | 'emote';
export type WardrobeAssetKey = `cosmetic:${string}` | `eye:${EyeStyleId}` | `emote:${string}`;
export type FinaleBossSlug = 'all-the-brains' | 'nebula-tri-hydra' | 'chrono-architect-zero';

export const cosmeticAssetKey = (cosmeticId: string): WardrobeAssetKey => `cosmetic:${cosmeticId}`;
export const eyeAssetKey = (eyeStyleId: EyeStyleId): WardrobeAssetKey => `eye:${eyeStyleId}`;
export const emoteAssetKey = (emoteId: string): WardrobeAssetKey => `emote:${emoteId}`;

export interface ParsedWardrobeAssetKey { kind: WardrobeAssetKind; id: string; }

export function parseWardrobeAssetKey(key: string): ParsedWardrobeAssetKey | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon), id = key.slice(colon + 1);
  if (!id) return null;
  if (kind === 'cosmetic' && COSMETICS_BY_ID[id]) return { kind: 'cosmetic', id };
  if (kind === 'eye' && EYE_STYLES_BY_ID[id as EyeStyleId]) return { kind: 'eye', id };
  if (kind === 'emote' && getEmoteById(id)) return { kind: 'emote', id };
  return null;
}

export function isValidWardrobeAssetKey(key: unknown): key is WardrobeAssetKey {
  return typeof key === 'string' && parseWardrobeAssetKey(key) !== null;
}

export type WardrobeUnlockSource =
  | { kind: 'starter' }
  | { kind: 'adventure_star'; levelId: string; levelName: string; star: 1 | 2 | 3; isBoss?: boolean; bossSlug?: FinaleBossSlug }
  | { kind: 'adventure_bounty_count'; count: number }
  | { kind: 'spire_act1_boss' }
  | { kind: 'spire_victory' }
  | { kind: 'spire_ascension'; minAscension: number }
  | { kind: 'spire_daily' }
  /** A living thing that follows you home from a Summit Peak climb (`src/lab/souvenirs.ts`). */
  | { kind: 'peak_souvenir' };

export interface WardrobeUnlockRule { key: WardrobeAssetKey; source: WardrobeUnlockSource; }

export const STARTER_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  'cosmetic:propeller_beanie', 'cosmetic:cool_shades', 'cosmetic:star_bandana',
  'cosmetic:explorer_vest', 'cosmetic:hero_cape', 'cosmetic:foam_finger',
  'cosmetic:goldfish_bowl', 'cosmetic:googly_goggles', 'cosmetic:banana_phone',
  'eye:happy_arcs', 'eye:spiral_swirl', 'emote:victory_boogie', 'emote:bouncy_vibe',
];

export const STARTER_WARDROBE_ASSET_SET: ReadonlySet<string> = new Set(STARTER_WARDROBE_ASSET_KEYS);

/** Living things you do not start with: each finished Summit Peak climb brings one home. */
export const PEAK_SOUVENIRS: readonly WardrobeAssetKey[] = LIVING_ITEMS.map((c) => cosmeticAssetKey(c.id)).filter((k) => !STARTER_WARDROBE_ASSET_SET.has(k));

export interface EarlyCampaignCosmeticDrop {
  levelId: '1-1' | '1-2' | '1-3' | '1-4' | '1-5';
  levelName: string;
  enemyName: string;
  slots: readonly CosmeticSlot[];
  cosmeticIds: readonly string[];
  assetKeys: readonly WardrobeAssetKey[];
}

const earlyPair = (
  levelId: EarlyCampaignCosmeticDrop['levelId'], levelName: string, enemyName: string,
  slots: readonly CosmeticSlot[], cosmeticIds: readonly string[]
): EarlyCampaignCosmeticDrop => ({ levelId, levelName, enemyName, slots, cosmeticIds, assetKeys: cosmeticIds.map(cosmeticAssetKey) });

export const EARLY_CAMPAIGN_COSMETIC_PAIRS: readonly EarlyCampaignCosmeticDrop[] = [
  earlyPair('1-1', 'First Light', 'Scout Bloop', ['hat', 'prop', 'cape'], ['antennae_bobble_band', 'wooden_spoon_scepter', 'pajama_cape_blanket']),
  earlyPair('1-2', 'Orange Clover', 'Poko-Spike', ['outfit', 'cape'], ['blast_powder_belt', 'pinata_confetti_pack']),
  earlyPair('1-3', 'All Kinds', 'Gloop-Hop', ['hat', 'prop'], ['snowball_fluff_hood', 'lollipop']),
  earlyPair('1-4', 'Boom Practice', 'Flip-Blink', ['hat', 'eyewear'], ['traffic_cone_spire', 'gecko_goggles']),
  earlyPair('1-5', 'Counting 1-2-3', 'Tally-Pip', ['hat', 'outfit'], ['dice_123_antenna', 'cozy_hoodie']),
];

const FINALE_BOSS_LABEL: Readonly<Record<FinaleBossSlug, string>> = {
  'all-the-brains': 'All the Brains',
  'nebula-tri-hydra': 'Nebula Tri-Hydra',
  'chrono-architect-zero': 'Chrono-Architect Zero',
};

type AdvDrop = readonly [WardrobeAssetKey, 1 | 2 | 3];
const adv = (
  levelId: string, levelName: string, drops: readonly AdvDrop[], isBoss?: true, bossSlug?: FinaleBossSlug
): WardrobeUnlockRule[] =>
  drops.map(([key, star]) => ({
    key,
    source: { kind: 'adventure_star', levelId, levelName, star, ...(isBoss ? { isBoss } : {}), ...(bossSlug ? { bossSlug } : {}) },
  }));

const bounty = (count: number, ...keys: WardrobeAssetKey[]): WardrobeUnlockRule[] =>
  keys.map((key) => ({ key, source: { kind: 'adventure_bounty_count', count } }));

const spire = (source: Exclude<WardrobeUnlockSource, { kind: 'starter' | 'adventure_star' | 'adventure_bounty_count' }>, ...keys: WardrobeAssetKey[]): WardrobeUnlockRule[] =>
  keys.map((key) => ({ key, source }));

export const WARDROBE_UNLOCK_RULES: readonly WardrobeUnlockRule[] = [
  // World 1: Sunny Meadow
  ...adv('1-1', 'First Light', [['cosmetic:antennae_bobble_band', 1], ['cosmetic:wooden_spoon_scepter', 1], ['cosmetic:pajama_cape_blanket', 3]]),
  ...adv('1-2', 'Orange Clover', [['cosmetic:blast_powder_belt', 1], ['cosmetic:pinata_confetti_pack', 3], ['eye:cozy_dots', 3]]),
  ...adv('1-3', 'All Kinds', [['cosmetic:snowball_fluff_hood', 1], ['cosmetic:lollipop', 3]]),
  ...adv('1-4', 'Boom Practice', [['cosmetic:traffic_cone_spire', 1], ['cosmetic:gecko_goggles', 1]]),
  ...adv('1-5', 'Counting 1-2-3', [['cosmetic:dice_123_antenna', 1], ['cosmetic:cozy_hoodie', 3]]),
  ...adv('1-5F', 'Fox Den', [['cosmetic:garden_gnome_hat', 1], ['cosmetic:echo_ripple_collar', 3]]),
  ...adv('1-6', 'Rainbow Hunt', [['cosmetic:prism_headband', 1], ['cosmetic:tractor_beam_cape', 3]]),
  ...adv('1-7', 'Star Power', [['cosmetic:tinfoil_emperor_crown', 1], ['cosmetic:karaoke_mic_prop', 3], ['eye:star_eyes', 3]]),
  ...adv('1-8', 'Shiny Loot', [['cosmetic:golden_coin_monocle', 1], ['cosmetic:perched_tangerine', 3]]),
  ...adv('1-9', 'First Awakening', [['cosmetic:fuse_spark_headband', 1], ['cosmetic:hive_wing_pack', 3]]),
  ...adv('1-10', 'Colander Clash', [['cosmetic:colander_space_helm', 1], ['cosmetic:knight_tunic', 1], ['cosmetic:plasma_ray_wand', 3], ['emote:hero_bow', 3]], true),
  // World 2: Crash-Site Woods
  ...adv('2-1', 'Ticking Clock', [['cosmetic:sleepy_nightcap', 1], ['cosmetic:time_hourglass_pack', 3]]),
  ...adv('2-2', 'Evolution Rising', [['cosmetic:oven_mitt_gauntlets', 1], ['cosmetic:party_cone', 3]]),
  ...adv('2-3', 'A Little Help', [['cosmetic:magnet_mark_collar', 1], ['cosmetic:frog_bucket_hat', 3]]),
  ...adv('2-4', 'Fuse Woods', [['cosmetic:glass_brain_jar', 1], ['cosmetic:scholar_glasses', 3]]),
  ...adv('2-5', 'Tangled Thicket', [['cosmetic:riveted_bot_chassis', 1], ['cosmetic:red_bell_collar', 2]]),
  ...adv('2-5C', "Corgi's Yard", [['cosmetic:link_ring_sash', 1], ['cosmetic:explorer_cap', 3]]),
  ...adv('2-6', 'Power Up', [['cosmetic:shopping_basket_armor', 1], ['cosmetic:rubber_duck_perch', 3]]),
  ...adv('2-7', 'Junk Drawer', [['cosmetic:hover_saucer_ring', 1], ['cosmetic:void_lantern_prop', 3]]),
  ...adv('2-8', 'Lights Out', [['cosmetic:clover_feather_badge', 1], ['cosmetic:ribbed_knit_beanie', 3], ['eye:sleepy_lids', 3]]),
  ...adv('2-8B', "Panda's Grove", [['cosmetic:rubber_boot_hat', 1], ['cosmetic:explorer_neckerchief', 3]]),
  ...adv('2-9', 'Prism Rush', [['cosmetic:rainbow_sweater', 2], ['cosmetic:sunbeam_shades', 3]]),
  ...adv('2-9P', 'Ice Floe', [['cosmetic:plunger_crown_hat', 1]]),
  ...adv('2-10', 'The Web', [['cosmetic:wizard_hat', 1], ['cosmetic:plunger_magic_wand', 1], ['cosmetic:fairy_wings', 1], ['emote:happy_zoomies_spin', 3]], true),
  // World 3: S.S. Galaxy Noggin
  ...adv('3-1', 'Fourth Trait', [['cosmetic:dish_antennae_band', 1], ['cosmetic:bounty_wanted_poncho', 2], ['cosmetic:lava_lamp_pack', 3]]),
  ...adv('3-2', 'Sabotage!', [['cosmetic:retro_boombox_prop', 1], ['cosmetic:cassette_tape_chain', 2], ['cosmetic:cowboy_hat', 3]]),
  ...adv('3-3', 'Wave Squad', [['cosmetic:alien_scanner_goggles', 1], ['cosmetic:bio_slime_poncho', 2], ['cosmetic:shading_stripe_scarf', 3]]),
  ...adv('3-3E', 'Detonator Bay', [['cosmetic:plasma_bomb_collar', 1]]),
  ...adv('3-3E2', 'Circuit Trap', [['cosmetic:cyber_coil_hood', 1]]),
  ...adv('3-4', 'Market Day', [['cosmetic:twin_badge_bandana', 1], ['cosmetic:neon_price_shades', 2], ['cosmetic:chef_toque', 3]]),
  ...adv('3-5', 'Dam Breaker', [['cosmetic:pirate_vest', 2], ['cosmetic:hard_hat_dome', 3]]),
  ...adv('3-5P', "Axolotl's Lagoon", [['cosmetic:rubber_chicken', 1], ['cosmetic:snorkel_brain_mask', 3]]),
  ...adv('3-6', "Fortune's Wheel", [['cosmetic:tiny_green_fedora', 1], ['cosmetic:dapper_bowtie', 2]]),
  ...adv('3-7', 'Drill Shaft', [['cosmetic:headlamp_mining_cap', 1], ['cosmetic:fog_cloak_shawl', 3]]),
  ...adv('3-8', 'Color Me Gone', [['cosmetic:disco_ball_helmet', 1], ['cosmetic:heart_glasses', 3]]),
  ...adv('3-8E', 'The Deep', [['cosmetic:wildcard_jester_cap', 1], ['cosmetic:ink_cloud_cape', 3]]),
  ...adv('3-9', 'Sticky Talons', [['cosmetic:glass_blade_scepter', 1], ['cosmetic:stolen_watch_bandolier', 3]]),
  ...adv('3-10', 'Stampede', [['cosmetic:viking_helm', 1], ['cosmetic:toaster_chest_plate', 2], ['cosmetic:hot_potato_wand', 3], ['emote:muscle_flex', 3]], true),
  // World 4: Planet Noggin-9
  ...adv('4-1', 'Ride the Wave', [['cosmetic:combo_meter_visor', 1], ['cosmetic:holo_card_cape', 3]]),
  ...adv('4-2', 'Buzzing', [['cosmetic:mirror_shard_monocle', 1], ['cosmetic:speed_goggles_helm', 3]]),
  ...adv('4-2E', 'Slam Arena', [['cosmetic:gravity_dumbbell_prop', 1]]),
  ...adv('4-2E2', 'Pulse Ridge', [['cosmetic:decoy_duck_mask', 1]]),
  ...adv('4-3', 'Circling', [['cosmetic:hover_drone_visor', 1], ['cosmetic:striped_fringe_scarf', 3]]),
  ...adv('4-4', 'Glass Cannon', [['cosmetic:coral_psychic_crest', 1], ['cosmetic:lotus_thruster_pack', 3]]),
  ...adv('4-5', 'Cold Justice', [['cosmetic:gavel_laser_prop', 1], ['cosmetic:chunky_knit_muffler', 3]]),
  ...adv('4-5E', 'Sentinel Ruins', [['cosmetic:arcade_joystick_prop', 1], ['cosmetic:tar_shield_poncho', 3]]),
  ...adv('4-6', 'Tick Tock', [['cosmetic:gravity_halo', 1]]),
  ...adv('4-7', 'Vortex Shuffle', [['cosmetic:vortex_honk_horn', 1], ['cosmetic:cozy_scarf_tails', 3]]),
  ...adv('4-7E', "Hoarder's Vault", [['cosmetic:monocle', 1], ['cosmetic:rotary_phone_pack', 3]]),
  ...adv('4-7E2', 'Oracle Chamber', [['cosmetic:encore_theater_mask', 1], ['cosmetic:psychic_bubble_crown', 3]]),
  ...adv('4-8', 'Polar Night', [['cosmetic:cryo_dome_collar', 1], ['eye:chill_lines', 3]]),
  ...adv('4-9', 'The Glare', [['cosmetic:psychic_third_eye', 1], ['cosmetic:long_fuse_sash', 3]]),
  ...adv('4-10', 'Dominion Pass', [['cosmetic:ice_prism_crest', 1], ['cosmetic:ninja_gi', 3]]),
  ...adv('4-11', 'Observatory Spire', [['cosmetic:crystal_dragon_horns', 1], ['cosmetic:wizard_robe', 1], ['cosmetic:magic_wand', 3]], true),
  // World 5: Overlord's Citadel & 3-Way Forked Finale
  ...adv('5-1', 'Tentacle Dock', [['cosmetic:tentacle_scarf', 1], ['cosmetic:starburst_shades', 3]]),
  ...adv('5-2', 'The Devourer', [['cosmetic:tri_shape_crown', 1], ['cosmetic:astronaut_suit', 3]]),
  ...adv('5-3', 'Last Light', [['cosmetic:starlight_hood_veil', 1], ['cosmetic:jet_pack', 3]]),
  ...adv('5-4', 'Quill Deck', [['cosmetic:mothership_admiral_coat', 1], ['cosmetic:album_stamp_visor', 3], ['eye:diamond_gleam', 3]]),
  ...adv('5-5', 'Starfall', [['cosmetic:all_brains_dome', 1], ['cosmetic:orbiting_mind_cards', 1], ['cosmetic:scepter_of_trioevo', 3]], true, 'all-the-brains'),
  ...adv('5-5B', 'Nebula Vortex', [['cosmetic:tri_lightning_halo', 1], ['cosmetic:galaxy_portal_cape', 1], ['cosmetic:prism_collar_crest', 3]], true, 'nebula-tri-hydra'),
  ...adv('5-5C', 'Chrono Spire', [['cosmetic:hourglass_brain_helm', 1], ['cosmetic:astrolabe_time_rings', 1], ['cosmetic:retro_alarm_staff', 3]], true, 'chrono-architect-zero'),
  // Adventure Bounties Milestones
  ...bounty(1, 'eye:plus_cross', 'cosmetic:sprout_leaf'),
  ...bounty(2, 'cosmetic:bunny_ears_headband', 'cosmetic:clover_leaf_collar'),
  ...bounty(3, 'cosmetic:prickle_quill_scarf', 'cosmetic:lily_pad_cloak'),
  ...bounty(5, 'cosmetic:pond_frog_pack', 'cosmetic:acorn_forager_vest'),
  // Starfall Summit Roguelike Milestones
  ...spire({ kind: 'spire_act1_boss' }, 'cosmetic:star_backpack', 'eye:target_rings', 'eye:googly_wide', 'emote:dramatic_oops'),
  ...spire({ kind: 'spire_victory' }, 'cosmetic:champion_trophy', 'cosmetic:tiny_top_hat', 'cosmetic:dapper_tuxedo', 'cosmetic:royal_crown', 'cosmetic:angel_wings'),
  ...spire({ kind: 'spire_ascension', minAscension: 1 }, 'cosmetic:cyber_visor', 'cosmetic:golden_halo', 'emote:counter_stance'),
  ...spire({ kind: 'spire_daily' }, 'emote:cool_shades_flex', 'cosmetic:pixel_shades'),
  ...PEAK_SOUVENIRS.map((key): WardrobeUnlockRule => ({ key, source: { kind: 'peak_souvenir' } })),
];

export const ALL_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  ...COSMETICS.map((c) => cosmeticAssetKey(c.id)),
  ...EYE_STYLES.map((e) => eyeAssetKey(e.id)),
  ...EMOTES.map((e) => emoteAssetKey(e.id)),
];

const SOURCE_BY_KEY = new Map<WardrobeAssetKey, WardrobeUnlockSource>();
const ADVENTURE_STAR_DROPS = new Map<string, WardrobeAssetKey[]>();
const ADVENTURE_LEVEL_COSMETICS = new Map<string, WardrobeAssetKey[]>();
const FINALE_BOSS_DROP_MAP = new Map<FinaleBossSlug, WardrobeAssetKey[]>();

const pushMap = <K,>(map: Map<K, WardrobeAssetKey[]>, k: K, val: WardrobeAssetKey) => {
  const list = map.get(k);
  if (list) list.push(val);
  else map.set(k, [val]);
};

for (const key of STARTER_WARDROBE_ASSET_KEYS) SOURCE_BY_KEY.set(key, { kind: 'starter' });
for (const rule of WARDROBE_UNLOCK_RULES) {
  SOURCE_BY_KEY.set(rule.key, rule.source);
  if (rule.source.kind === 'adventure_star') {
    pushMap(ADVENTURE_STAR_DROPS, `${rule.source.levelId}:${rule.source.star}`, rule.key);
    if (rule.key.startsWith('cosmetic:')) pushMap(ADVENTURE_LEVEL_COSMETICS, rule.source.levelId, rule.key);
    if (rule.source.bossSlug) pushMap(FINALE_BOSS_DROP_MAP, rule.source.bossSlug, rule.key);
  }
}

export function cosmeticsForAdventureStar(levelId: string, star: 1 | 2 | 3): readonly WardrobeAssetKey[] {
  return ADVENTURE_STAR_DROPS.get(`${levelId}:${star}`) ?? [];
}

export function cosmeticsForAdventureLevel(levelId: string): readonly WardrobeAssetKey[] {
  return ADVENTURE_LEVEL_COSMETICS.get(levelId) ?? [];
}

export function cosmeticsForFinaleBoss(bossSlug: FinaleBossSlug, star?: 1 | 2 | 3): readonly WardrobeAssetKey[] {
  if (!star) return FINALE_BOSS_DROP_MAP.get(bossSlug) ?? [];
  return WARDROBE_UNLOCK_RULES
    .filter((r) => r.source.kind === 'adventure_star' && r.source.bossSlug === bossSlug && r.source.star === star)
    .map((r) => r.key);
}

export function cosmeticsForBountyMilestone(completedCount: number): WardrobeAssetKey[] {
  return WARDROBE_UNLOCK_RULES
    .filter((r) => r.source.kind === 'adventure_bounty_count' && completedCount >= r.source.count)
    .map((r) => r.key);
}

export interface SpireUnlockProgressInput {
  clearedAct1Boss?: boolean;
  wonClimb?: boolean;
  highestAscensionCleared?: number;
  completedDaily?: boolean;
}

export function evaluateSpireWardrobeUnlocks(input: SpireUnlockProgressInput): WardrobeAssetKey[] {
  const clearedAct1 = Boolean(input.clearedAct1Boss || input.wonClimb);
  const wonClimb = Boolean(input.wonClimb);
  const asc = input.highestAscensionCleared ?? -1;
  const daily = Boolean(input.completedDaily);
  const out: WardrobeAssetKey[] = [];
  for (const { key, source: s } of WARDROBE_UNLOCK_RULES) {
    if (
      (s.kind === 'spire_act1_boss' && clearedAct1) ||
      (s.kind === 'spire_victory' && wonClimb) ||
      (s.kind === 'spire_ascension' && asc >= s.minAscension) ||
      (s.kind === 'spire_daily' && daily)
    ) out.push(key);
  }
  return out;
}

export function getWardrobeUnlockSource(key: WardrobeAssetKey): WardrobeUnlockSource {
  return SOURCE_BY_KEY.get(key) ?? { kind: 'starter' };
}

export function formatWardrobeUnlockShortHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter': return 'FREE';
    case 'adventure_star':
      return source.star <= 2 ? (source.isBoss ? `${source.levelId} Boss` : `${source.levelId} Clear`) : `${source.levelId} ★`;
    case 'adventure_bounty_count': return source.count === 1 ? '1 Bounty' : `${source.count} Bounties`;
    case 'spire_act1_boss': return 'Summit Act 1';
    case 'spire_victory': return 'Summit Win';
    case 'spire_ascension': return `Summit Asc ${source.minAscension}+`;
    case 'spire_daily': return 'Daily Summit';
    case 'peak_souvenir': return 'Summit Peak';
  }
}

export function formatWardrobeUnlockHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter': return 'Starter Wardrobe — unlocked from the start!';
    case 'adventure_star':
      if (source.bossSlug) {
        const bossName = FINALE_BOSS_LABEL[source.bossSlug];
        return source.star <= 2
          ? `Defeat ${bossName} on ${source.levelId} ${source.levelName} in Adventure`
          : `Complete a Challenge vs ${bossName} on ${source.levelId} ${source.levelName} in Adventure`;
      }
      return source.star <= 2
        ? (source.isBoss ? `Defeat Boss ${source.levelId} ${source.levelName} in Adventure` : `Clear ${source.levelId} ${source.levelName} in Adventure`)
        : `Complete a Challenge on ${source.levelId} ${source.levelName} in Adventure`;
    case 'adventure_bounty_count':
      return source.count === 1 ? 'Complete your first Bounty in Adventure Mode' : `Complete ${source.count} Bounties in Adventure Mode`;
    case 'spire_act1_boss': return 'Defeat the Act 1 Boss in Starfall Summit';
    case 'spire_victory': return 'Win a Starfall Summit climb';
    case 'spire_ascension': return `Clear Starfall Summit Ascension ${source.minAscension}+`;
    case 'spire_daily': return 'Complete a Daily Climb in Starfall Summit';
    case 'peak_souvenir': return 'Climb Summit Peak to floor 3 or higher. Something will follow you home';
  }
}

const SLOT_LABEL: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hat', eyewear: 'Shades', neck: 'Neckwear', outfit: 'Outfit', cape: 'Cape', prop: 'Prop',
};
const SLOT_ICON: Readonly<Record<CosmeticSlot, IconName>> = {
  hat: 'delapouite/jester-hat', eyewear: 'lorc/spectacles', neck: 'lorc/gem-pendant',
  outfit: 'lorc/angel-outfit', cape: 'lorc/angel-wings', prop: 'lorc/crystal-wand',
};

export interface WardrobeAssetDisplay {
  key: WardrobeAssetKey; kind: WardrobeAssetKind; id: string; name: string; tagline: string;
  categoryLabel: string; icon: IconName; source: WardrobeUnlockSource; shortHint: string; fullHint: string;
  slot?: CosmeticSlot; cosmetic?: CosmeticItemDef; eyeStyle?: EyeStyleDef; emote?: EmoteDef;
}

export function describeWardrobeAsset(key: WardrobeAssetKey): WardrobeAssetDisplay | null {
  const parsed = parseWardrobeAssetKey(key);
  if (!parsed) return null;
  const source = getWardrobeUnlockSource(key);
  const base = { key, source, shortHint: formatWardrobeUnlockShortHint(source), fullHint: formatWardrobeUnlockHint(source) };

  if (parsed.kind === 'cosmetic') {
    const item = COSMETICS_BY_ID[parsed.id];
    return item ? { ...base, kind: 'cosmetic', id: item.id, name: item.name, tagline: item.tagline, categoryLabel: SLOT_LABEL[item.slot], icon: SLOT_ICON[item.slot], slot: item.slot, cosmetic: item } : null;
  }
  if (parsed.kind === 'eye') {
    const eye = EYE_STYLES_BY_ID[parsed.id as EyeStyleId];
    return eye ? { ...base, kind: 'eye', id: eye.id, name: eye.name, tagline: eye.tagline, categoryLabel: 'Eye Style', icon: eye.icon, eyeStyle: eye } : null;
  }
  const emote = getEmoteById(parsed.id);
  return emote ? { ...base, kind: 'emote', id: emote.id, name: emote.name, tagline: emote.tagline, categoryLabel: 'Emote', icon: emote.icon, emote } : null;
}
