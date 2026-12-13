/**
 * Canonical Wardrobe Asset Distribution & Unlock Catalog for NShapes.
 *
 * Every wearable cosmetic (149 across 6 slots: 58 storybook classics + 91 Alien
 * Invasion game/alien/salvage items), swappable eye style (10), and emote (8)
 * is 100% free to earn through gameplay — never paywalled:
 *   - 10 Starter Wardrobe items (1 per wearable slot + 2 eyes + 2 emotes) are
 *     unlocked from Day 1 so Style Store and "Surprise Me!" are immediately fun.
 *   - 100% of all 61 campaign Adventure battles (48 main levels including the
 *     3-way forked World 5 Finale + 13 side branches) grant 1–3 unique,
 *     non-colliding wearable cosmetics visibly worn by that battle's alien
 *     (127 Adventure cosmetic drops total, 3 signature drops per Overlord on
 *     `5-5 Starfall`, `5-5B Nebula Vortex`, and `5-5C Chrono Spire`) + 8
 *     Adventure eye/emote drops!
 *   - Bonus Critter Fan-Souvenirs & Starfall Summit trophies are distributed
 *     across Adventure Bounty milestones (8 assets) and Starfall Summit climbs /
 *     bosses / Ascensions / Daily runs (14 assets).
 *
 * Single source of truth: Adventure `levels.ts`, `rewards.ts`, `progress.ts`, `SpireMode.tsx`,
 * `FreePlayMode.tsx`, `StyleStoreModal.tsx`, and `WardrobeUnlockView.tsx` all
 * derive drop triggers and lock hints directly from this file so hints can never
 * drift from actual gameplay rewards.
 */
import type { IconName } from '@/components/Icon';
import { COSMETICS, COSMETICS_BY_ID } from './cosmetics';
import { EYE_STYLES, EYE_STYLES_BY_ID } from './emotions';
import { EMOTES, getEmoteById } from './emotes';
import type {
  CosmeticItemDef,
  CosmeticSlot,
  EmoteDef,
  EyeStyleDef,
  EyeStyleId,
} from './types';

export type WardrobeAssetKind = 'cosmetic' | 'eye' | 'emote';

/** Canonical string key identifying any unlockable wardrobe asset. */
export type WardrobeAssetKey = `cosmetic:${string}` | `eye:${EyeStyleId}` | `emote:${string}`;

export type FinaleBossSlug = 'all-the-brains' | 'nebula-tri-hydra' | 'chrono-architect-zero';

export const cosmeticAssetKey = (cosmeticId: string): WardrobeAssetKey =>
  `cosmetic:${cosmeticId}`;
export const eyeAssetKey = (eyeStyleId: EyeStyleId): WardrobeAssetKey =>
  `eye:${eyeStyleId}`;
export const emoteAssetKey = (emoteId: string): WardrobeAssetKey =>
  `emote:${emoteId}`;

export interface ParsedWardrobeAssetKey {
  kind: WardrobeAssetKind;
  id: string;
}

export function parseWardrobeAssetKey(key: string): ParsedWardrobeAssetKey | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon);
  const id = key.slice(colon + 1);
  if (!id) return null;
  if (kind === 'cosmetic' && COSMETICS_BY_ID[id]) {
    return { kind: 'cosmetic', id };
  }
  if (kind === 'eye' && EYE_STYLES_BY_ID[id as EyeStyleId]) {
    return { kind: 'eye', id };
  }
  if (kind === 'emote' && getEmoteById(id)) {
    return { kind: 'emote', id };
  }
  return null;
}

export function isValidWardrobeAssetKey(key: unknown): key is WardrobeAssetKey {
  return typeof key === 'string' && parseWardrobeAssetKey(key) !== null;
}

/** Where a wardrobe asset is earned across the game. */
export type WardrobeUnlockSource =
  | { kind: 'starter' }
  | {
      kind: 'adventure_star';
      levelId: string;
      levelName: string;
      star: 1 | 2 | 3;
      isBoss?: boolean;
      bossSlug?: FinaleBossSlug;
    }
  | { kind: 'adventure_bounty_count'; count: number }
  | { kind: 'spire_act1_boss' }
  | { kind: 'spire_victory' }
  | { kind: 'spire_ascension'; minAscension: number }
  | { kind: 'spire_daily' };

export interface WardrobeUnlockRule {
  key: WardrobeAssetKey;
  source: WardrobeUnlockSource;
}

/**
 * 10 Starter Wardrobe assets unlocked immediately from Day 1 (1 per wearable
 * slot + 2 eye styles + 2 emotes) so Style Store & Surprise Me! work right away.
 */
export const STARTER_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  'cosmetic:propeller_beanie',
  'cosmetic:cool_shades',
  'cosmetic:star_bandana',
  'cosmetic:explorer_vest',
  'cosmetic:hero_cape',
  'cosmetic:foam_finger',
  'eye:happy_arcs',
  'eye:spiral_swirl',
  'emote:victory_boogie',
  'emote:bouncy_vibe',
];

export const STARTER_WARDROBE_ASSET_SET: ReadonlySet<string> = new Set(STARTER_WARDROBE_ASSET_KEYS);

export interface EarlyCampaignCosmeticDrop {
  levelId: '1-1' | '1-2' | '1-3' | '1-4' | '1-5';
  levelName: string;
  enemyName: string;
  slots: readonly CosmeticSlot[];
  cosmeticIds: readonly string[];
  assetKeys: readonly WardrobeAssetKey[];
}

/**
 * Levels 1-1 through 1-5 early campaign alien cosmetic sets.
 * Every alien wears non-colliding cosmetics across distinct slots so players can
 * equip all of an early alien's loot together without slot conflicts.
 */
export const EARLY_CAMPAIGN_COSMETIC_PAIRS: readonly EarlyCampaignCosmeticDrop[] = [
  {
    levelId: '1-1',
    levelName: 'First Light',
    enemyName: 'Scout Bloop',
    slots: ['hat', 'prop', 'cape'],
    cosmeticIds: ['antennae_bobble_band', 'wooden_spoon_scepter', 'pajama_cape_blanket'],
    assetKeys: [
      'cosmetic:antennae_bobble_band',
      'cosmetic:wooden_spoon_scepter',
      'cosmetic:pajama_cape_blanket',
    ],
  },
  {
    levelId: '1-2',
    levelName: 'Red Clover',
    enemyName: 'Poko-Spike',
    slots: ['outfit', 'cape'],
    cosmeticIds: ['blast_powder_belt', 'pinata_confetti_pack'],
    assetKeys: ['cosmetic:blast_powder_belt', 'cosmetic:pinata_confetti_pack'],
  },
  {
    levelId: '1-3',
    levelName: 'All Kinds',
    enemyName: 'Gloop-Hop',
    slots: ['hat', 'prop'],
    cosmeticIds: ['snowball_fluff_hood', 'lollipop'],
    assetKeys: ['cosmetic:snowball_fluff_hood', 'cosmetic:lollipop'],
  },
  {
    levelId: '1-4',
    levelName: 'Boom Practice',
    enemyName: 'Flip-Blink',
    slots: ['hat', 'eyewear'],
    cosmeticIds: ['traffic_cone_spire', 'gecko_goggles'],
    assetKeys: ['cosmetic:traffic_cone_spire', 'cosmetic:gecko_goggles'],
  },
  {
    levelId: '1-5',
    levelName: 'Counting Acorns',
    enemyName: 'Tally-Pip',
    slots: ['hat', 'outfit'],
    cosmeticIds: ['dice_123_antenna', 'cozy_hoodie'],
    assetKeys: ['cosmetic:dice_123_antenna', 'cosmetic:cozy_hoodie'],
  },
];

const FINALE_BOSS_LABEL: Readonly<Record<FinaleBossSlug, string>> = {
  'all-the-brains': 'All the Brains',
  'nebula-tri-hydra': 'Nebula Tri-Hydra',
  'chrono-architect-zero': 'Chrono-Architect Zero',
};

/**
 * Complete unlock distribution for the remaining 157 wardrobe assets across:
 *   - Adventure Mode: 127 wearable cosmetics across all 61 campaign battles
 *     (1–3 per battle, 1:1 with each Overlord's forked finale node) + 5 eyes + 3 emotes = 135
 *   - Adventure Bounty Milestones: 7 Bonus Critter Fan-Souvenirs + 1 eye = 8
 *   - Starfall Summit Milestones: 9 cosmetics + 2 eyes + 3 emotes = 14
 */
export const WARDROBE_UNLOCK_RULES: readonly WardrobeUnlockRule[] = [
  // ── World 1: Sunny Meadow (Main 1-1..1-10 + Side Path 1-5F) ──
  // 1-1 First Light (Scout Bloop)
  { key: 'cosmetic:antennae_bobble_band', source: { kind: 'adventure_star', levelId: '1-1', levelName: 'First Light', star: 1 } },
  { key: 'cosmetic:wooden_spoon_scepter', source: { kind: 'adventure_star', levelId: '1-1', levelName: 'First Light', star: 1 } },
  { key: 'cosmetic:pajama_cape_blanket', source: { kind: 'adventure_star', levelId: '1-1', levelName: 'First Light', star: 3 } },
  // 1-2 Red Clover (Poko-Spike)
  { key: 'cosmetic:blast_powder_belt', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 1 } },
  { key: 'cosmetic:pinata_confetti_pack', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 3 } },
  { key: 'eye:cozy_dots', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 3 } },
  // 1-3 All Kinds (Gloop-Hop)
  { key: 'cosmetic:snowball_fluff_hood', source: { kind: 'adventure_star', levelId: '1-3', levelName: 'All Kinds', star: 1 } },
  { key: 'cosmetic:lollipop', source: { kind: 'adventure_star', levelId: '1-3', levelName: 'All Kinds', star: 3 } },
  // 1-4 Boom Practice (Flip-Blink)
  { key: 'cosmetic:traffic_cone_spire', source: { kind: 'adventure_star', levelId: '1-4', levelName: 'Boom Practice', star: 1 } },
  { key: 'cosmetic:gecko_goggles', source: { kind: 'adventure_star', levelId: '1-4', levelName: 'Boom Practice', star: 1 } },
  // 1-5 Counting Acorns (Tally-Pip)
  { key: 'cosmetic:dice_123_antenna', source: { kind: 'adventure_star', levelId: '1-5', levelName: 'Counting Acorns', star: 1 } },
  { key: 'cosmetic:cozy_hoodie', source: { kind: 'adventure_star', levelId: '1-5', levelName: 'Counting Acorns', star: 3 } },
  // 1-5F Fox Den (Pounce-Bloop)
  { key: 'cosmetic:garden_gnome_hat', source: { kind: 'adventure_star', levelId: '1-5F', levelName: 'Fox Den', star: 1 } },
  { key: 'cosmetic:echo_ripple_collar', source: { kind: 'adventure_star', levelId: '1-5F', levelName: 'Fox Den', star: 3 } },
  // 1-6 Rainbow Hunt (Prism-Wing Zyl)
  { key: 'cosmetic:prism_headband', source: { kind: 'adventure_star', levelId: '1-6', levelName: 'Rainbow Hunt', star: 1 } },
  { key: 'cosmetic:tractor_beam_cape', source: { kind: 'adventure_star', levelId: '1-6', levelName: 'Rainbow Hunt', star: 3 } },
  // 1-7 Star Power (Toot-Quill)
  { key: 'cosmetic:tinfoil_emperor_crown', source: { kind: 'adventure_star', levelId: '1-7', levelName: 'Star Power', star: 1 } },
  { key: 'cosmetic:karaoke_mic_prop', source: { kind: 'adventure_star', levelId: '1-7', levelName: 'Star Power', star: 3 } },
  { key: 'eye:star_eyes', source: { kind: 'adventure_star', levelId: '1-7', levelName: 'Star Power', star: 3 } },
  // 1-8 Shiny Loot (Bling-Digger)
  { key: 'cosmetic:golden_coin_monocle', source: { kind: 'adventure_star', levelId: '1-8', levelName: 'Shiny Loot', star: 1 } },
  { key: 'cosmetic:perched_tangerine', source: { kind: 'adventure_star', levelId: '1-8', levelName: 'Shiny Loot', star: 3 } },
  // 1-9 Fuse Meadow (Buzz-Fuzz)
  { key: 'cosmetic:fuse_spark_headband', source: { kind: 'adventure_star', levelId: '1-9', levelName: 'Fuse Meadow', star: 1 } },
  { key: 'cosmetic:hive_wing_pack', source: { kind: 'adventure_star', levelId: '1-9', levelName: 'Fuse Meadow', star: 3 } },
  // 1-10 Shell Shock (Commander Clank-Dome — World 1 Boss)
  { key: 'cosmetic:colander_space_helm', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 1, isBoss: true } },
  { key: 'cosmetic:knight_tunic', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 1, isBoss: true } },
  { key: 'cosmetic:plasma_ray_wand', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 3, isBoss: true } },
  { key: 'emote:hero_bow', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 3, isBoss: true } },

  // ── World 2: Whispering Woods (Main 2-1..2-10 + Side Paths 2-5C, 2-8B, 2-9P) ──
  // 2-1 Ticking Clock (Snooze-Jar)
  { key: 'cosmetic:sleepy_nightcap', source: { kind: 'adventure_star', levelId: '2-1', levelName: 'Ticking Clock', star: 1 } },
  { key: 'cosmetic:time_hourglass_pack', source: { kind: 'adventure_star', levelId: '2-1', levelName: 'Ticking Clock', star: 3 } },
  // 2-2 Evolution Rising (Ember-Gloop)
  { key: 'cosmetic:oven_mitt_gauntlets', source: { kind: 'adventure_star', levelId: '2-2', levelName: 'Evolution Rising', star: 1 } },
  { key: 'cosmetic:party_cone', source: { kind: 'adventure_star', levelId: '2-2', levelName: 'Evolution Rising', star: 3 } },
  // 2-3 Tangled Thicket (Snare-Spinner)
  { key: 'cosmetic:magnet_mark_collar', source: { kind: 'adventure_star', levelId: '2-3', levelName: 'Tangled Thicket', star: 1 } },
  { key: 'cosmetic:frog_bucket_hat', source: { kind: 'adventure_star', levelId: '2-3', levelName: 'Tangled Thicket', star: 3 } },
  // 2-4 A Little Help (Inspector Shush-Lens)
  { key: 'cosmetic:glass_brain_jar', source: { kind: 'adventure_star', levelId: '2-4', levelName: 'A Little Help', star: 1 } },
  { key: 'cosmetic:scholar_glasses', source: { kind: 'adventure_star', levelId: '2-4', levelName: 'A Little Help', star: 3 } },
  // 2-5 Power Up (Hoard-Bot)
  { key: 'cosmetic:riveted_bot_chassis', source: { kind: 'adventure_star', levelId: '2-5', levelName: 'Power Up', star: 1 } },
  { key: 'cosmetic:red_bell_collar', source: { kind: 'adventure_star', levelId: '2-5', levelName: 'Power Up', star: 2 } },
  // 2-5C Corgi's Yard (Napper-Tug)
  { key: 'cosmetic:link_ring_sash', source: { kind: 'adventure_star', levelId: '2-5C', levelName: "Corgi's Yard", star: 1 } },
  { key: 'cosmetic:explorer_cap', source: { kind: 'adventure_star', levelId: '2-5C', levelName: "Corgi's Yard", star: 3 } },
  // 2-6 Junk Drawer (Junk-Worm)
  { key: 'cosmetic:shopping_basket_armor', source: { kind: 'adventure_star', levelId: '2-6', levelName: 'Junk Drawer', star: 1 } },
  { key: 'cosmetic:rubber_duck_perch', source: { kind: 'adventure_star', levelId: '2-6', levelName: 'Junk Drawer', star: 3 } },
  // 2-7 Lights Out (Hoot-Beam)
  { key: 'cosmetic:hover_saucer_ring', source: { kind: 'adventure_star', levelId: '2-7', levelName: 'Lights Out', star: 1 } },
  { key: 'cosmetic:void_lantern_prop', source: { kind: 'adventure_star', levelId: '2-7', levelName: 'Lights Out', star: 3 } },
  // 2-8 Shield Wall (Feint-Pip)
  { key: 'cosmetic:clover_feather_badge', source: { kind: 'adventure_star', levelId: '2-8', levelName: 'Shield Wall', star: 1 } },
  { key: 'cosmetic:ribbed_knit_beanie', source: { kind: 'adventure_star', levelId: '2-8', levelName: 'Shield Wall', star: 3 } },
  { key: 'eye:sleepy_lids', source: { kind: 'adventure_star', levelId: '2-8', levelName: 'Shield Wall', star: 3 } },
  // 2-8B Panda's Grove (Ram-Grudge)
  { key: 'cosmetic:rubber_boot_hat', source: { kind: 'adventure_star', levelId: '2-8B', levelName: "Panda's Grove", star: 1 } },
  { key: 'cosmetic:explorer_neckerchief', source: { kind: 'adventure_star', levelId: '2-8B', levelName: "Panda's Grove", star: 3 } },
  // 2-9 Prism Rush (Glint-Bot)
  { key: 'cosmetic:rainbow_sweater', source: { kind: 'adventure_star', levelId: '2-9', levelName: 'Prism Rush', star: 2 } },
  { key: 'cosmetic:sunbeam_shades', source: { kind: 'adventure_star', levelId: '2-9', levelName: 'Prism Rush', star: 3 } },
  // 2-9P Ice Floe (Chrono-Swoop)
  { key: 'cosmetic:plunger_crown_hat', source: { kind: 'adventure_star', levelId: '2-9P', levelName: 'Ice Floe', star: 1 } },
  // 2-10 The Web (Dr. Web-Plunger — World 2 Boss)
  { key: 'cosmetic:wizard_hat', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 1, isBoss: true } },
  { key: 'cosmetic:plunger_magic_wand', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 1, isBoss: true } },
  { key: 'cosmetic:fairy_wings', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 1, isBoss: true } },
  { key: 'emote:happy_zoomies_spin', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 3, isBoss: true } },

  // ── World 3: Amber Canyon (Main 3-1..3-10 + Side Paths 3-3E, 3-3E2, 3-5P, 3-8E) ──
  // 3-1 Fourth Trait (Cinder-Dish)
  { key: 'cosmetic:dish_antennae_band', source: { kind: 'adventure_star', levelId: '3-1', levelName: 'Fourth Trait', star: 1 } },
  { key: 'cosmetic:bounty_wanted_poncho', source: { kind: 'adventure_star', levelId: '3-1', levelName: 'Fourth Trait', star: 2 } },
  { key: 'cosmetic:lava_lamp_pack', source: { kind: 'adventure_star', levelId: '3-1', levelName: 'Fourth Trait', star: 3 } },
  // 3-2 Sabotage! (Jammer-Zix)
  { key: 'cosmetic:retro_boombox_prop', source: { kind: 'adventure_star', levelId: '3-2', levelName: 'Sabotage!', star: 1 } },
  { key: 'cosmetic:cassette_tape_chain', source: { kind: 'adventure_star', levelId: '3-2', levelName: 'Sabotage!', star: 2 } },
  { key: 'cosmetic:cowboy_hat', source: { kind: 'adventure_star', levelId: '3-2', levelName: 'Sabotage!', star: 3 } },
  // 3-3 Marching Ants (Drone-Ant Bip / Trooper-Ant Bop / Matriarch Vox-Ant)
  { key: 'cosmetic:alien_scanner_goggles', source: { kind: 'adventure_star', levelId: '3-3', levelName: 'Marching Ants', star: 1 } },
  { key: 'cosmetic:bio_slime_poncho', source: { kind: 'adventure_star', levelId: '3-3', levelName: 'Marching Ants', star: 2 } },
  { key: 'cosmetic:shading_stripe_scarf', source: { kind: 'adventure_star', levelId: '3-3', levelName: 'Marching Ants', star: 3 } },
  // 3-3E The Ant Hill (Detonator Swarm-Pods)
  { key: 'cosmetic:plasma_bomb_collar', source: { kind: 'adventure_star', levelId: '3-3E', levelName: 'The Ant Hill', star: 1 } },
  // 3-3E2 Viper Pit (Fang-Circuit)
  { key: 'cosmetic:cyber_coil_hood', source: { kind: 'adventure_star', levelId: '3-3E2', levelName: 'Viper Pit', star: 1 } },
  // 3-4 Market Day (Hustle-Giggle / Haggler-Zing / Tycoon Giggle-Dome)
  { key: 'cosmetic:twin_badge_bandana', source: { kind: 'adventure_star', levelId: '3-4', levelName: 'Market Day', star: 1 } },
  { key: 'cosmetic:neon_price_shades', source: { kind: 'adventure_star', levelId: '3-4', levelName: 'Market Day', star: 2 } },
  { key: 'cosmetic:chef_toque', source: { kind: 'adventure_star', levelId: '3-4', levelName: 'Market Day', star: 3 } },
  // 3-5 Dam Breaker (Dam-Bot Chomp)
  { key: 'cosmetic:pirate_vest', source: { kind: 'adventure_star', levelId: '3-5', levelName: 'Dam Breaker', star: 2 } },
  { key: 'cosmetic:hard_hat_dome', source: { kind: 'adventure_star', levelId: '3-5', levelName: 'Dam Breaker', star: 3 } },
  // 3-5P Axolotl's Lagoon (Hydro-Pinch)
  { key: 'cosmetic:rubber_chicken', source: { kind: 'adventure_star', levelId: '3-5P', levelName: "Axolotl's Lagoon", star: 1 } },
  { key: 'cosmetic:snorkel_brain_mask', source: { kind: 'adventure_star', levelId: '3-5P', levelName: "Axolotl's Lagoon", star: 3 } },
  // 3-6 Fortune's Wheel (Gamble-Imp Krax)
  { key: 'cosmetic:tiny_green_fedora', source: { kind: 'adventure_star', levelId: '3-6', levelName: "Fortune's Wheel", star: 1 } },
  { key: 'cosmetic:dapper_bowtie', source: { kind: 'adventure_star', levelId: '3-6', levelName: "Fortune's Wheel", star: 2 } },
  // 3-7 Mole Hole (Tunnel-Bore)
  { key: 'cosmetic:headlamp_mining_cap', source: { kind: 'adventure_star', levelId: '3-7', levelName: 'Mole Hole', star: 1 } },
  { key: 'cosmetic:fog_cloak_shawl', source: { kind: 'adventure_star', levelId: '3-7', levelName: 'Mole Hole', star: 3 } },
  // 3-8 Color Me Gone (Chroma-Disco)
  { key: 'cosmetic:disco_ball_helmet', source: { kind: 'adventure_star', levelId: '3-8', levelName: 'Color Me Gone', star: 1 } },
  { key: 'cosmetic:heart_glasses', source: { kind: 'adventure_star', levelId: '3-8', levelName: 'Color Me Gone', star: 3 } },
  // 3-8E The Deep (Ink-Nebula)
  { key: 'cosmetic:wildcard_jester_cap', source: { kind: 'adventure_star', levelId: '3-8E', levelName: 'The Deep', star: 1 } },
  { key: 'cosmetic:ink_cloud_cape', source: { kind: 'adventure_star', levelId: '3-8E', levelName: 'The Deep', star: 3 } },
  // 3-9 Sticky Talons (Chrono-Crow)
  { key: 'cosmetic:glass_blade_scepter', source: { kind: 'adventure_star', levelId: '3-9', levelName: 'Sticky Talons', star: 1 } },
  { key: 'cosmetic:stolen_watch_bandolier', source: { kind: 'adventure_star', levelId: '3-9', levelName: 'Sticky Talons', star: 3 } },
  // 3-10 Stampede (DJ Ram-Toaster — World 3 Boss)
  { key: 'cosmetic:viking_helm', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 1, isBoss: true } },
  { key: 'cosmetic:toaster_chest_plate', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 2, isBoss: true } },
  { key: 'cosmetic:hot_potato_wand', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 3, isBoss: true } },
  { key: 'emote:muscle_flex', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 3, isBoss: true } },

  // ── World 4: Frost Peaks (Main 4-1..4-11 + Side Paths 4-2E, 4-2E2, 4-5E, 4-7E, 4-7E2) ──
  // 4-1 Ride the Wave (Wave-Surfer Vex)
  { key: 'cosmetic:combo_meter_visor', source: { kind: 'adventure_star', levelId: '4-1', levelName: 'Ride the Wave', star: 1 } },
  { key: 'cosmetic:holo_card_cape', source: { kind: 'adventure_star', levelId: '4-1', levelName: 'Ride the Wave', star: 3 } },
  // 4-2 Buzzing (Hyper-Buzz)
  { key: 'cosmetic:mirror_shard_monocle', source: { kind: 'adventure_star', levelId: '4-2', levelName: 'Buzzing', star: 1 } },
  { key: 'cosmetic:speed_goggles_helm', source: { kind: 'adventure_star', levelId: '4-2', levelName: 'Buzzing', star: 3 } },
  // 4-2E Bear Country (Slam-Cortex)
  { key: 'cosmetic:gravity_dumbbell_prop', source: { kind: 'adventure_star', levelId: '4-2E', levelName: 'Bear Country', star: 1 } },
  // 4-2E2 Claw Ridge (Razor-Pulse)
  { key: 'cosmetic:decoy_duck_mask', source: { kind: 'adventure_star', levelId: '4-2E2', levelName: 'Claw Ridge', star: 1 } },
  // 4-3 Circling (Orbit-Vulture)
  { key: 'cosmetic:hover_drone_visor', source: { kind: 'adventure_star', levelId: '4-3', levelName: 'Circling', star: 1 } },
  { key: 'cosmetic:striped_fringe_scarf', source: { kind: 'adventure_star', levelId: '4-3', levelName: 'Circling', star: 3 } },
  // 4-4 Glass Cannon (Sting-Lotus)
  { key: 'cosmetic:coral_psychic_crest', source: { kind: 'adventure_star', levelId: '4-4', levelName: 'Glass Cannon', star: 1 } },
  { key: 'cosmetic:lotus_thruster_pack', source: { kind: 'adventure_star', levelId: '4-4', levelName: 'Glass Cannon', star: 3 } },
  // 4-5 Cold Justice (Magistrate Frost-Mind)
  { key: 'cosmetic:gavel_laser_prop', source: { kind: 'adventure_star', levelId: '4-5', levelName: 'Cold Justice', star: 1 } },
  { key: 'cosmetic:chunky_knit_muffler', source: { kind: 'adventure_star', levelId: '4-5', levelName: 'Cold Justice', star: 3 } },
  // 4-5E Sentinel Ruins (Monolith-Brain)
  { key: 'cosmetic:arcade_joystick_prop', source: { kind: 'adventure_star', levelId: '4-5E', levelName: 'Sentinel Ruins', star: 1 } },
  { key: 'cosmetic:tar_shield_poncho', source: { kind: 'adventure_star', levelId: '4-5E', levelName: 'Sentinel Ruins', star: 3 } },
  // 4-6 Tick Tock (Viper-Clock)
  { key: 'cosmetic:gravity_halo', source: { kind: 'adventure_star', levelId: '4-6', levelName: 'Tick Tock', star: 1 } },
  // 4-7 Wild Goose Chase (Honk-Vortex)
  { key: 'cosmetic:vortex_honk_horn', source: { kind: 'adventure_star', levelId: '4-7', levelName: 'Wild Goose Chase', star: 1 } },
  { key: 'cosmetic:cozy_scarf_tails', source: { kind: 'adventure_star', levelId: '4-7', levelName: 'Wild Goose Chase', star: 3 } },
  // 4-7E Hoarder's Den (Vault-Beav)
  { key: 'cosmetic:monocle', source: { kind: 'adventure_star', levelId: '4-7E', levelName: "Hoarder's Den", star: 1 } },
  { key: 'cosmetic:rotary_phone_pack', source: { kind: 'adventure_star', levelId: '4-7E', levelName: "Hoarder's Den", star: 3 } },
  // 4-7E2 Ink Grotto (Octo-Oracle)
  { key: 'cosmetic:encore_theater_mask', source: { kind: 'adventure_star', levelId: '4-7E2', levelName: 'Ink Grotto', star: 1 } },
  { key: 'cosmetic:psychic_bubble_crown', source: { kind: 'adventure_star', levelId: '4-7E2', levelName: 'Ink Grotto', star: 3 } },
  // 4-8 Polar Night (Cryo-Cortex)
  { key: 'cosmetic:cryo_dome_collar', source: { kind: 'adventure_star', levelId: '4-8', levelName: 'Polar Night', star: 1 } },
  { key: 'eye:chill_lines', source: { kind: 'adventure_star', levelId: '4-8', levelName: 'Polar Night', star: 3 } },
  // 4-9 The Glare (Oracle Cyclo-Vox)
  { key: 'cosmetic:psychic_third_eye', source: { kind: 'adventure_star', levelId: '4-9', levelName: 'The Glare', star: 1 } },
  { key: 'cosmetic:long_fuse_sash', source: { kind: 'adventure_star', levelId: '4-9', levelName: 'The Glare', star: 3 } },
  // 4-10 Fang Gully (Fang-Dominion)
  { key: 'cosmetic:ice_prism_crest', source: { kind: 'adventure_star', levelId: '4-10', levelName: 'Fang Gully', star: 1 } },
  { key: 'cosmetic:ninja_gi', source: { kind: 'adventure_star', levelId: '4-10', levelName: 'Fang Gully', star: 3 } },
  // 4-11 Dragon's Roost (Arch-Psychic Draconis — World 4 Boss)
  { key: 'cosmetic:crystal_dragon_horns', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 1, isBoss: true } },
  { key: 'cosmetic:wizard_robe', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 1, isBoss: true } },
  { key: 'cosmetic:magic_wand', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 3, isBoss: true } },

  // ── World 5: Starfall Summit Campaign (5-1..5-4 + 3-Way Forked Finale 5-5 / 5-5B / 5-5C) ──
  // 5-1 Drowned Gear (Admiral Tentacortex)
  { key: 'cosmetic:tentacle_scarf', source: { kind: 'adventure_star', levelId: '5-1', levelName: 'Drowned Gear', star: 1 } },
  { key: 'cosmetic:starburst_shades', source: { kind: 'adventure_star', levelId: '5-1', levelName: 'Drowned Gear', star: 3 } },
  // 5-2 The Devourer (Void-Maw Omega)
  { key: 'cosmetic:tri_shape_crown', source: { kind: 'adventure_star', levelId: '5-2', levelName: 'The Devourer', star: 1 } },
  { key: 'cosmetic:astronaut_suit', source: { kind: 'adventure_star', levelId: '5-2', levelName: 'The Devourer', star: 3 } },
  // 5-3 Last Light (Chrono-Reaper Nyx)
  { key: 'cosmetic:starlight_hood_veil', source: { kind: 'adventure_star', levelId: '5-3', levelName: 'Last Light', star: 1 } },
  { key: 'cosmetic:jet_pack', source: { kind: 'adventure_star', levelId: '5-3', levelName: 'Last Light', star: 3 } },
  // 5-4 Needle Ridge (Viceroy Quill-Star)
  { key: 'cosmetic:mothership_admiral_coat', source: { kind: 'adventure_star', levelId: '5-4', levelName: 'Needle Ridge', star: 1 } },
  { key: 'cosmetic:album_stamp_visor', source: { kind: 'adventure_star', levelId: '5-4', levelName: 'Needle Ridge', star: 3 } },
  { key: 'eye:diamond_gleam', source: { kind: 'adventure_star', levelId: '5-4', levelName: 'Needle Ridge', star: 3 } },
  // 5-5 Starfall — Finale Overlord I: All the Brains (Center Peak)
  { key: 'cosmetic:all_brains_dome', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 1, isBoss: true, bossSlug: 'all-the-brains' } },
  { key: 'cosmetic:orbiting_mind_cards', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 1, isBoss: true, bossSlug: 'all-the-brains' } },
  { key: 'cosmetic:scepter_of_nshapes', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 3, isBoss: true, bossSlug: 'all-the-brains' } },
  // 5-5B Nebula Vortex — Finale Overlord II: Nebula Tri-Hydra (Left Peak)
  { key: 'cosmetic:tri_lightning_halo', source: { kind: 'adventure_star', levelId: '5-5B', levelName: 'Nebula Vortex', star: 1, isBoss: true, bossSlug: 'nebula-tri-hydra' } },
  { key: 'cosmetic:galaxy_portal_cape', source: { kind: 'adventure_star', levelId: '5-5B', levelName: 'Nebula Vortex', star: 1, isBoss: true, bossSlug: 'nebula-tri-hydra' } },
  { key: 'cosmetic:prism_collar_crest', source: { kind: 'adventure_star', levelId: '5-5B', levelName: 'Nebula Vortex', star: 3, isBoss: true, bossSlug: 'nebula-tri-hydra' } },
  // 5-5C Chrono Spire — Finale Overlord III: Chrono-Architect Zero (Right Peak)
  { key: 'cosmetic:hourglass_brain_helm', source: { kind: 'adventure_star', levelId: '5-5C', levelName: 'Chrono Spire', star: 1, isBoss: true, bossSlug: 'chrono-architect-zero' } },
  { key: 'cosmetic:astrolabe_time_rings', source: { kind: 'adventure_star', levelId: '5-5C', levelName: 'Chrono Spire', star: 1, isBoss: true, bossSlug: 'chrono-architect-zero' } },
  { key: 'cosmetic:retro_alarm_staff', source: { kind: 'adventure_star', levelId: '5-5C', levelName: 'Chrono Spire', star: 3, isBoss: true, bossSlug: 'chrono-architect-zero' } },

  // ── Adventure Bounties Milestones (Bonus Critter Fan-Souvenirs + Plus Cross Eyes = 8 assets) ──
  { key: 'eye:plus_cross', source: { kind: 'adventure_bounty_count', count: 1 } },
  { key: 'cosmetic:sprout_leaf', source: { kind: 'adventure_bounty_count', count: 1 } },
  { key: 'cosmetic:bunny_ears_headband', source: { kind: 'adventure_bounty_count', count: 2 } },
  { key: 'cosmetic:clover_leaf_collar', source: { kind: 'adventure_bounty_count', count: 2 } },
  { key: 'cosmetic:prickle_quill_scarf', source: { kind: 'adventure_bounty_count', count: 3 } },
  { key: 'cosmetic:lily_pad_cloak', source: { kind: 'adventure_bounty_count', count: 3 } },
  { key: 'cosmetic:pond_frog_pack', source: { kind: 'adventure_bounty_count', count: 5 } },
  { key: 'cosmetic:acorn_forager_vest', source: { kind: 'adventure_bounty_count', count: 5 } },

  // ── Starfall Summit Roguelike Milestones (14 assets) ──
  { key: 'cosmetic:star_backpack', source: { kind: 'spire_act1_boss' } },
  { key: 'eye:target_rings', source: { kind: 'spire_act1_boss' } },
  { key: 'eye:googly_wide', source: { kind: 'spire_act1_boss' } },
  { key: 'emote:dramatic_oops', source: { kind: 'spire_act1_boss' } },
  { key: 'cosmetic:champion_trophy', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:tiny_top_hat', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:dapper_tuxedo', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:royal_crown', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:angel_wings', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:cyber_visor', source: { kind: 'spire_ascension', minAscension: 1 } },
  { key: 'cosmetic:golden_halo', source: { kind: 'spire_ascension', minAscension: 1 } },
  { key: 'emote:counter_stance', source: { kind: 'spire_ascension', minAscension: 1 } },
  { key: 'emote:cool_shades_flex', source: { kind: 'spire_daily' } },
  { key: 'cosmetic:pixel_shades', source: { kind: 'spire_daily' } },
];

/** Every wardrobe asset key in the entire catalog (149 cosmetics + 10 eyes + 8 emotes = 167). */
export const ALL_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  ...COSMETICS.map(c => cosmeticAssetKey(c.id)),
  ...EYE_STYLES.map(e => eyeAssetKey(e.id)),
  ...EMOTES.map(e => emoteAssetKey(e.id)),
];

const SOURCE_BY_KEY = new Map<WardrobeAssetKey, WardrobeUnlockSource>();
for (const key of STARTER_WARDROBE_ASSET_KEYS) {
  SOURCE_BY_KEY.set(key, { kind: 'starter' });
}
for (const rule of WARDROBE_UNLOCK_RULES) {
  SOURCE_BY_KEY.set(rule.key, rule.source);
}

const ADVENTURE_STAR_DROPS = new Map<string, WardrobeAssetKey[]>();
const ADVENTURE_LEVEL_COSMETICS = new Map<string, WardrobeAssetKey[]>();
const FINALE_BOSS_DROP_MAP = new Map<FinaleBossSlug, WardrobeAssetKey[]>();

for (const rule of WARDROBE_UNLOCK_RULES) {
  if (rule.source.kind === 'adventure_star') {
    const k = `${rule.source.levelId}:${rule.source.star}`;
    const list = ADVENTURE_STAR_DROPS.get(k);
    if (list) list.push(rule.key);
    else ADVENTURE_STAR_DROPS.set(k, [rule.key]);

    if (rule.key.startsWith('cosmetic:')) {
      const levelList = ADVENTURE_LEVEL_COSMETICS.get(rule.source.levelId);
      if (levelList) levelList.push(rule.key);
      else ADVENTURE_LEVEL_COSMETICS.set(rule.source.levelId, [rule.key]);
    }

    if (rule.source.bossSlug) {
      const bossList = FINALE_BOSS_DROP_MAP.get(rule.source.bossSlug);
      if (bossList) bossList.push(rule.key);
      else FINALE_BOSS_DROP_MAP.set(rule.source.bossSlug, [rule.key]);
    }
  }
}

/** Wardrobe asset keys awarded by earning `star` on Adventure `levelId`. */
export function cosmeticsForAdventureStar(levelId: string, star: 1 | 2 | 3): readonly WardrobeAssetKey[] {
  return ADVENTURE_STAR_DROPS.get(`${levelId}:${star}`) ?? [];
}

/** All wearable cosmetic keys (`cosmetic:*`) awarded across stars 1..3 of Adventure `levelId`. */
export function cosmeticsForAdventureLevel(levelId: string): readonly WardrobeAssetKey[] {
  return ADVENTURE_LEVEL_COSMETICS.get(levelId) ?? [];
}

/** Signature wearable cosmetic keys (`cosmetic:*`) for a specific 5-5 Finale Overlord. */
export function cosmeticsForFinaleBoss(
  bossSlug: FinaleBossSlug,
  star?: 1 | 2 | 3
): readonly WardrobeAssetKey[] {
  if (!star) return FINALE_BOSS_DROP_MAP.get(bossSlug) ?? [];
  return WARDROBE_UNLOCK_RULES.filter(
    (r) =>
      r.source.kind === 'adventure_star' &&
      r.source.bossSlug === bossSlug &&
      r.source.star === star
  ).map((r) => r.key);
}

/** Wardrobe asset keys earned once a player has completed at least `completedCount` Adventure Bounties. */
export function cosmeticsForBountyMilestone(completedCount: number): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  for (const rule of WARDROBE_UNLOCK_RULES) {
    if (rule.source.kind === 'adventure_bounty_count' && completedCount >= rule.source.count) {
      out.push(rule.key);
    }
  }
  return out;
}

export interface SpireUnlockProgressInput {
  /** True when the player just defeated Act 1 Boss OR has reached Act 2+ / bestFloor >= 6 */
  clearedAct1Boss?: boolean;
  /** True when the player won a Summit climb (or has meta.victories >= 1) */
  wonClimb?: boolean;
  /** Highest Ascension cleared (>= 1 unlocks Ascension 1+ cosmetics; -1 if none) */
  highestAscensionCleared?: number;
  /** True when the player has completed a Daily Summit climb */
  completedDaily?: boolean;
}

/** Evaluate all Starfall Summit wardrobe assets earned for the given progress state. */
export function evaluateSpireWardrobeUnlocks(input: SpireUnlockProgressInput): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  const clearedAct1 = Boolean(input.clearedAct1Boss || input.wonClimb);
  const wonClimb = Boolean(input.wonClimb);
  const asc = input.highestAscensionCleared ?? -1;
  const daily = Boolean(input.completedDaily);

  for (const rule of WARDROBE_UNLOCK_RULES) {
    const s = rule.source;
    if (s.kind === 'spire_act1_boss' && clearedAct1) out.push(rule.key);
    else if (s.kind === 'spire_victory' && wonClimb) out.push(rule.key);
    else if (s.kind === 'spire_ascension' && asc >= s.minAscension) out.push(rule.key);
    else if (s.kind === 'spire_daily' && daily) out.push(rule.key);
  }
  return out;
}

/** Look up the canonical unlock source for any wardrobe asset key. */
export function getWardrobeUnlockSource(key: WardrobeAssetKey): WardrobeUnlockSource {
  return SOURCE_BY_KEY.get(key) ?? { kind: 'starter' };
}

/** Short pill label for locked cards inside Style Store (fits narrow 320px/375px cards cleanly). */
export function formatWardrobeUnlockShortHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter':
      return 'FREE';
    case 'adventure_star':
      if (source.star <= 2) {
        return source.isBoss ? `${source.levelId} Boss` : `${source.levelId} Clear`;
      }
      return `${source.levelId} ★`;
    case 'adventure_bounty_count':
      return source.count === 1 ? '1 Bounty' : `${source.count} Bounties`;
    case 'spire_act1_boss':
      return 'Summit Act 1';
    case 'spire_victory':
      return 'Summit Win';
    case 'spire_ascension':
      return `Summit Asc ${source.minAscension}+`;
    case 'spire_daily':
      return 'Daily Summit';
  }
}

/** Full plain-English unlock hint shown in Style Store captions & reward explainers. */
export function formatWardrobeUnlockHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter':
      return 'Starter Wardrobe — unlocked from the start!';
    case 'adventure_star':
      if (source.bossSlug) {
        const bossName = FINALE_BOSS_LABEL[source.bossSlug];
        return source.star <= 2
          ? `Defeat ${bossName} on ${source.levelId} ${source.levelName} in Adventure`
          : `Complete a Challenge vs ${bossName} on ${source.levelId} ${source.levelName} in Adventure`;
      }
      if (source.star <= 2) {
        return source.isBoss
          ? `Defeat Boss ${source.levelId} ${source.levelName} in Adventure`
          : `Clear ${source.levelId} ${source.levelName} in Adventure`;
      }
      return `Complete a Challenge on ${source.levelId} ${source.levelName} in Adventure`;
    case 'adventure_bounty_count':
      return source.count === 1
        ? 'Complete your first Bounty in Adventure Mode'
        : `Complete ${source.count} Bounties in Adventure Mode`;
    case 'spire_act1_boss':
      return 'Defeat the Act 1 Boss in Starfall Summit';
    case 'spire_victory':
      return 'Win a Starfall Summit climb';
    case 'spire_ascension':
      return `Clear Starfall Summit Ascension ${source.minAscension}+`;
    case 'spire_daily':
      return 'Complete a Daily Climb in Starfall Summit';
  }
}

const SLOT_LABEL: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hat',
  eyewear: 'Shades',
  neck: 'Neckwear',
  outfit: 'Outfit',
  cape: 'Cape',
  prop: 'Prop',
};

const SLOT_ICON: Readonly<Record<CosmeticSlot, IconName>> = {
  hat: 'delapouite/jester-hat',
  eyewear: 'lorc/spectacles',
  neck: 'lorc/gem-pendant',
  outfit: 'lorc/angel-outfit',
  cape: 'lorc/angel-wings',
  prop: 'lorc/crystal-wand',
};

export interface WardrobeAssetDisplay {
  key: WardrobeAssetKey;
  kind: WardrobeAssetKind;
  id: string;
  name: string;
  tagline: string;
  categoryLabel: string;
  icon: IconName;
  source: WardrobeUnlockSource;
  shortHint: string;
  fullHint: string;
  slot?: CosmeticSlot;
  cosmetic?: CosmeticItemDef;
  eyeStyle?: EyeStyleDef;
  emote?: EmoteDef;
}

/** Resolve rich UI display metadata for any wardrobe asset key. */
export function describeWardrobeAsset(key: WardrobeAssetKey): WardrobeAssetDisplay | null {
  const parsed = parseWardrobeAssetKey(key);
  if (!parsed) return null;
  const source = getWardrobeUnlockSource(key);
  const shortHint = formatWardrobeUnlockShortHint(source);
  const fullHint = formatWardrobeUnlockHint(source);

  if (parsed.kind === 'cosmetic') {
    const item = COSMETICS_BY_ID[parsed.id];
    if (!item) return null;
    return {
      key,
      kind: 'cosmetic',
      id: item.id,
      name: item.name,
      tagline: item.tagline,
      categoryLabel: SLOT_LABEL[item.slot],
      icon: SLOT_ICON[item.slot],
      source,
      shortHint,
      fullHint,
      slot: item.slot,
      cosmetic: item,
    };
  }

  if (parsed.kind === 'eye') {
    const eye = EYE_STYLES_BY_ID[parsed.id as EyeStyleId];
    if (!eye) return null;
    return {
      key,
      kind: 'eye',
      id: eye.id,
      name: eye.name,
      tagline: eye.tagline,
      categoryLabel: 'Eye Style',
      icon: eye.icon,
      source,
      shortHint,
      fullHint,
      eyeStyle: eye,
    };
  }

  const emote = getEmoteById(parsed.id);
  if (!emote) return null;
  return {
    key,
    kind: 'emote',
    id: emote.id,
    name: emote.name,
    tagline: emote.tagline,
    categoryLabel: 'Emote',
    icon: emote.icon,
    source,
    shortHint,
    fullHint,
    emote,
  };
}
