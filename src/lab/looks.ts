/**
 * What there is to wear, and who wins it: one look for each hero at each difficulty, 45 in all.
 *
 * Winning at a difficulty brings that hero's look and the easier ones, so Big Brain as everybody is the whole wardrobe.
 * Every style that is not free from the start is in exactly one look. The first piece is the star of the look: only a
 * win brings it, while a climb that fell high enough brings home one of the others (`souvenirs.ts`).
 */
import type { WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { CharacterName } from '@/types';
import { LAB_DIFFICULTIES, labDifficulty, labDifficultyRank } from './difficulty';
import type { LabDifficultyId } from './types';

export interface LabLook {
  id: string;
  hero: CharacterName;
  difficulty: LabDifficultyId;
  name: string;
  pieces: readonly WardrobeAssetKey[];
}

/** A look's name, then its pieces, star first. A bare word is something to wear. */
type Row = readonly [name: string, pieces: string];

const ROWS: Readonly<Partial<Record<CharacterName, readonly [standard: Row, challenging: Row, bigBrain: Row]>>> = {
  'Orange Tabby': [
    ['House Cat', 'red_bell_collar cozy_hoodie ribbed_knit_beanie eye:chill_lines'],
    ['It Fell by Itself', 'traffic_cone_spire toaster_chest_plate rubber_chicken emote:dramatic_oops'],
    ['Totally Innocent', 'broody_nest angel_wings golden_halo echo_ripple_collar'],
  ],
  'Sly Fox': [
    ['Card Shark', 'wildcard_jester_cap holo_card_cape dapper_bowtie emote:cool_shades_flex'],
    ['Now You See Me', 'decoy_duck_mask orbiting_mind_cards encore_theater_mask magic_wand'],
    ['Goose Chase', 'angry_goose tri_lightning_halo bounty_wanted_poncho hover_drone_visor'],
  ],
  Corgi: [
    ['Good Dog', 'party_cone clover_leaf_collar eye:star_eyes emote:happy_zoomies_spin'],
    ['Best in Show', 'royal_crown okayest_medal knight_tunic champion_trophy'],
    ['Birthday Dog', 'birthday_cake pinata_confetti_pack rainbow_sweater lollipop'],
  ],
  'Emperor Penguin': [
    ['Snow Day', 'snowball_fluff_hood striped_fringe_scarf cozy_scarf_tails eye:googly_wide'],
    ['Black Tie', 'tiny_top_hat dapper_tuxedo monocle emote:hero_bow'],
    ['Penguins Can Fly', 'duck_floatie jet_pack ice_prism_crest cryo_dome_collar'],
  ],
  Axolotl: [
    ['Bubble Bath', 'snorkel_brain_mask bio_slime_poncho antennae_bobble_band plasma_ray_wand'],
    ['Reef Royalty', 'coral_psychic_crest tentacle_scarf ink_cloud_cape heart_glasses'],
    ['Deep Sea Boba', 'extra_boba psychic_bubble_crown lava_lamp_pack psychic_third_eye'],
  ],
  Panda: [
    ['Bamboo Snack', 'sprout_leaf acorn_forager_vest wooden_spoon_scepter eye:diamond_gleam'],
    ['Black Belt', 'ninja_gi glass_blade_scepter shading_stripe_scarf emote:counter_stance'],
    ['Tea Master', 'teapot_hat lotus_thruster_pack scholar_glasses twin_badge_bandana'],
  ],
  'Cairn Turtle': [
    ['Trail Guide', 'explorer_cap star_backpack explorer_neckerchief gecko_goggles'],
    ['Rock Solid', 'gerald_rock hard_hat_dome tar_shield_poncho link_ring_sash'],
    ['Slow Express', 'snail_express time_hourglass_pack album_stamp_visor hourglass_brain_helm'],
  ],
  'Ember Tiger': [
    ['Little Viking', 'viking_helm prickle_quill_scarf gravity_dumbbell_prop emote:muscle_flex'],
    ['Short Fuse', 'fuse_spark_headband blast_powder_belt long_fuse_sash hot_potato_wand'],
    ['Toast Dragon', 'toaster_jets crystal_dragon_horns combo_meter_visor plasma_bomb_collar'],
  ],
  'Plump Pig': [
    ['Market Day', 'chef_toque shopping_basket_armor neon_price_shades oven_mitt_gauntlets'],
    ['Breakfast in Bed', 'pancake_stack egg_shades pajama_cape_blanket retro_alarm_staff'],
    ['Spaghetti Night', 'spaghetti_scarf avocado_suit colander_space_helm golden_coin_monocle'],
  ],
  Monkey: [
    ['Arcade Kid', 'arcade_joystick_prop pixel_shades dice_123_antenna cassette_tape_chain'],
    ['King of the Bathroom', 'plunger_crown_hat plunger_magic_wand rubber_boot_hat eye:target_rings'],
    ['Stowaway in Space', 'stowaway_pack astronaut_suit all_brains_dome void_lantern_prop'],
  ],
  'Bandit Raccoon': [
    ['Finders Keepers', 'tinfoil_emperor_crown stolen_watch_bandolier retro_boombox_prop eye:plus_cross'],
    ['Gold Rush', 'cowboy_hat fog_cloak_shawl clover_feather_badge headlamp_mining_cap'],
    ['It Was Not Me', 'total_disguise gavel_laser_prop magnet_mark_collar'],
  ],
  'Crafty Platypus': [
    ['Secret Agent', 'tiny_green_fedora cyber_visor rotary_phone_pack dish_antennae_band'],
    ['Bath Time', 'rubber_duck_perch pond_frog_pack vortex_honk_horn'],
    ['Spare Parts', 'box_robot hive_wing_pack alien_scanner_goggles prism_headband'],
  ],
  'Chill Capybara': [
    ['Hot Spring', 'perched_tangerine lily_pad_cloak chunky_knit_muffler eye:cozy_dots'],
    ['Pool Party', 'frog_bucket_hat hover_saucer_ring sunbeam_shades karaoke_mic_prop'],
    ['Storm Captain', 'rain_cloud mothership_admiral_coat tractor_beam_cape cyber_coil_hood'],
  ],
  'Sleepy Sloth': [
    ['Sweet Dreams', 'sleepy_nightcap fairy_wings starlight_hood_veil eye:sleepy_lids'],
    ['Slow Magic', 'wizard_hat wizard_robe astrolabe_time_rings garden_gnome_hat'],
    ['Do Not Disturb', 'ferret_scarf cactus_pal galaxy_portal_cape glass_brain_jar'],
  ],
  'March Hare': [
    ['Captain Hop', 'pirate_vest bunny_ears_headband mirror_shard_monocle tri_shape_crown'],
    ['Turbo Bunny', 'speed_goggles_helm riveted_bot_chassis prism_collar_crest gravity_halo'],
    ['Disco Hop', 'balloon_bunch disco_ball_helmet starburst_shades scepter_of_trioevo'],
  ],
};

const keyOf = (piece: string): WardrobeAssetKey => (piece.includes(':') ? piece : `cosmetic:${piece}`) as WardrobeAssetKey;

/** Relaxed has no looks of its own: it is the way in, and the wardrobe is what comes after. */
const LOOK_DIFFICULTIES = LAB_DIFFICULTIES.filter(d => d.rank >= 0);

export const LAB_LOOKS: readonly LabLook[] = (Object.entries(ROWS) as [CharacterName, readonly Row[]][]).flatMap(([hero, rows]) =>
  rows.map(([name, pieces], i) => ({ id: `${hero}:${LOOK_DIFFICULTIES[i].id}`, hero, difficulty: LOOK_DIFFICULTIES[i].id, name, pieces: pieces.split(' ').map(keyOf) })));

const LOOK_OF: ReadonlyMap<string, LabLook> = new Map(LAB_LOOKS.flatMap(look => look.pieces.map(key => [key, look] as const)));

/** The look a style belongs to. None for what is free from the start. */
export const lookOf = (key: WardrobeAssetKey): LabLook | null => LOOK_OF.get(key) ?? null;

export const labLook = (hero: CharacterName, difficulty: LabDifficultyId): LabLook | null =>
  LAB_LOOKS.find(l => l.hero === hero && l.difficulty === difficulty) ?? null;

/** Everything a win at this difficulty is worth: its own look and the easier ones, easiest first. */
export const looksUpTo = (hero: CharacterName, difficulty: LabDifficultyId): LabLook[] =>
  LAB_LOOKS.filter(l => l.hero === hero && labDifficultyRank(l.difficulty) <= labDifficultyRank(difficulty));

/** Where a locked style comes from, for the wardrobe. */
export const lookHint = (key: WardrobeAssetKey): string => {
  const look = lookOf(key);
  if (!look) return 'Yours from the start!';
  const harder = look.difficulty === 'big_brain' ? '' : ' or harder';
  return `Win as ${look.hero} on ${labDifficulty(look.difficulty).name}${harder}`;
};
