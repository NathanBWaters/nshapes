/**
 * Fighters (characters). A fighter brings no gear: its identity is two
 * passives that change HOW you play (data/passives.ts), grown through a
 * web-shaped skill tree bought with stars (data/skillTrees.ts). Charms are the
 * whole weapon loadout.
 */
import type { CharacterName } from '@/types';
import { normalizeFighterName } from '@/utils/fighterMigration';
import type { FighterDef } from '../types';

/**
 * Orange Tabby baseline buff constants — keeps starter punchy at full HP
 * (+4 claw dmg on every Set + free 1-hit Wave-1 Shield) while sharpening
 * the iconic low-HP comeback (+3 dmg per missing heart).
 */
export const ORANGE_TABBY_BASELINE = {
  scrappyBase: 4,
  scrappyPerHeart: 3,
  wave1PounceShield: 1,
} as const;

/** Friendly playstyle callout badges for the Friend Rescue modal picker. */
export const FIGHTER_RESCUE_BADGES: Readonly<Partial<Record<CharacterName, string>>> = {
  Axolotl: 'Tidal Counter',
  Corgi: 'Board Master',
  'Sly Fox': 'Speed Combo',
  Panda: 'Shield Bruiser',
  'Emperor Penguin': 'Deliberate Sniper',
  'Cairn Turtle': 'Living Monument',
  'Cinder Drake': 'Ember Harvester',
  'Prism Frog': 'Chromatic Climber',
  'Bandit Raccoon': 'Contraband Forger',
  'Mimic Octopus': 'Three-Shell Illusionist',
  'Storm Jellyfish': 'Voltaic Stormcaller',
  'Snap Viper': 'Coiled Ambush',
  'March Hare': 'Beat Conductor',
};

export const FIGHTERS: FighterDef[] = [
  {
    name: 'Orange Tabby',
    shortName: 'Tabby',
    icon: 'lorc/cat',
    signature: 'fighter_healing',
    blurb: 'Scrappy brawler: +4 claw damage on every Set, +3 per missing heart, a Wave-1 Shield (blocks any 1 hit), and Nine Lives.',
    passives: ['nine_lives', 'scrappy'],
    scalingPassives: ['tabby_scar_ledger', 'tabby_demolition_fervor', 'tabby_cataclysm_purr'],
  },
  {
    name: 'Sly Fox',
    shortName: 'Sly Fox',
    icon: 'caro-asercion/fox',
    signature: 'fighter_fire',
    blurb: 'Speed demon: match manual Sets within 6s to build Combo; every 3 Combo steps powers up your next manual Set for +10 damage and ×1.35.',
    passives: ['combo', 'hot_streak'],
    scalingPassives: ['fox_afterburner', 'fox_wildfire_sly', 'fox_phantom_heist'],
  },
  {
    name: 'Panda',
    shortName: 'Panda',
    icon: 'delapouite/panda',
    signature: 'fighter_grace',
    blurb: 'Shield bruiser: starts each wave with 1 Overshield; losing a heart or blocking a hit with Shield builds Grudge for a huge counter-Set.',
    passives: ['grudge', 'thick_hide'],
    scalingPassives: ['panda_iron_karma', 'panda_seismic_weight', 'panda_zen_counterweight'],
  },
  {
    name: 'Emperor Penguin',
    shortName: 'Penguin',
    icon: 'delapouite/penguin',
    signature: 'fighter_foresight',
    blurb: 'Deliberate sniper: wait 5s+ for Patience bonus damage, and freeze the clock with Rainbow Strikes while Patience keeps ticking.',
    passives: ['patience', 'deep_freeze'],
    scalingPassives: ['penguin_glacial_epoch', 'penguin_aurora_refraction', 'penguin_permafrost_canvas'],
  },
  {
    name: 'Corgi',
    shortName: 'Corgi',
    icon: 'delapouite/sitting-dog',
    signature: 'fighter_growth',
    blurb: 'Board shaper: matches bonus cards to Fetch new ones, and every 5th Set zooms the whole board clean with Power cards and a Shield.',
    passives: ['zoomies', 'fetch'],
    scalingPassives: ['corgi_royal_kennel', 'corgi_golden_retriever', 'corgi_zoomies_overdrive'],
  },
  {
    name: 'Axolotl',
    shortName: 'Axolotl',
    icon: 'caro-asercion/axolotl',
    signature: 'fighter_oracle',
    blurb: 'Tide counter-striker: widens Perfect Parries, splashes counter waves that surge Big Scoop, and triggers Echo Sets.',
    passives: ['big_scoop', 'tidal_counter'],
    scalingPassives: ['axolotl_abyssal_undertow', 'axolotl_coral_network', 'axolotl_prophetic_tide'],
  },
  {
    name: 'Cairn Turtle',
    shortName: 'Cairn',
    icon: 'lorc/turtle',
    signature: 'fighter_cairn',
    blurb: 'Stone sculptor: turns a card into a Sticky Cairn that grows stronger each time you match it, then shatters in a 2×2 blast. Sets without a Cairn deal 20% less, and ignored Cairns crumble.',
    passives: ['living_monument'],
    scalingPassives: ['cairn_tectonic_heirloom', 'cairn_bedrock_foundation', 'cairn_avalanche_quarry'],
  },
  {
    name: 'Cinder Drake',
    shortName: 'Drake',
    icon: 'lorc/dragon-head',
    signature: 'fighter_drake',
    blurb: 'Ember eater: every Set lights an Ember that turns White-Hot right before burning out for big bonus damage, but skipping live Embers deals 25% less and expired Embers block spots.',
    passives: ['crucible_blaze'],
    scalingPassives: ['drake_white_hot_furnace', 'drake_ash_phoenix', 'drake_solar_flare'],
  },
  {
    name: 'Prism Frog',
    shortName: 'Prism',
    icon: 'lorc/frog',
    signature: 'fighter_prism',
    blurb: 'Color climber: make Sets with more differing features in a row (1, then 2, then 3) for rising damage and evolution charge, but repeating the same count twice deals 25% less.',
    passives: ['chromatic_ladder'],
    scalingPassives: ['frog_harmonic_crescendo', 'frog_four_trait_virtuoso', 'frog_spectrum_cascade'],
  },
  {
    name: 'Bandit Raccoon',
    shortName: 'Bandit',
    icon: 'delapouite/raccoon-head',
    signature: 'fighter_raccoon',
    blurb: 'Masked forger: starts with 2 Graces and a Stamp that turns 1-feature near-misses into bonus Contraband Sets (+6 and ×1.15), but honest Sets deal 20% less and bigger mistakes cost 2 hearts.',
    passives: ['counterfeit_stamp'],
    scalingPassives: ['raccoon_compound_interest', 'raccoon_master_forger', 'raccoon_black_market_syndicate'],
  },
  {
    name: 'Mimic Octopus',
    shortName: 'Mimic',
    icon: 'lorc/octopus',
    signature: 'fighter_octopus',
    blurb: 'Sleight-of-hand trickster: the 3rd card you tap doubles all of its bonuses, and new face-down Shells deal extra damage when matched blind — but tapping an ordinary card 3rd deals 20% less.',
    passives: ['three_shell_finale'],
    scalingPassives: ['octopus_grand_prestige', 'octopus_ink_mirror', 'octopus_kraken_choreography'],
  },
  {
    name: 'Storm Jellyfish',
    shortName: 'Storm',
    icon: 'lorc/jellyfish',
    signature: 'fighter_storm',
    blurb: 'Storm caller: match all Bolts to turn on an extra card feature for big Storm damage, and match all Bolts again to add a 2nd feature — but make a Set without a hint before the 10s timer ends or lose 1 heart.',
    passives: ['voltaic_storm'],
    scalingPassives: ['jellyfish_eye_of_supercell', 'jellyfish_voltaic_conduit', 'jellyfish_tempest_conductor'],
  },
  {
    name: 'Snap Viper',
    shortName: 'Viper',
    icon: 'lorc/snake',
    signature: 'fighter_viper',
    blurb: 'Ambush predator: waiting steadily boosts your next Set up to ×1.5, then you must land a 2nd Set within 3s or lose 1 heart — and a 3rd Set within 3s hits for ×2.',
    passives: ['coiled_ambush'],
    scalingPassives: ['viper_neurotoxin_fangs', 'viper_serpent_parry', 'viper_hydra_shedding'],
  },
  {
    name: 'March Hare',
    shortName: 'Hare',
    icon: 'delapouite/rabbit',
    signature: 'fighter_hare',
    blurb: 'Rhythm conductor: match inside the pulsing beat window (2.2s–4.4s) to build Harmony for rising damage and doubled triggers, but rushing or waiting too long deals 25% less and resets.',
    passives: ['four_four_pocket'],
    scalingPassives: ['hare_symphonic_crescendo', 'hare_double_time_echo', 'hare_fermata_overture'],
  },
];

export const STARTING_FIGHTERS: CharacterName[] = ['Orange Tabby'];

export const getFighter = (name: string): FighterDef => {
  const canonical = normalizeFighterName(name);
  const f = FIGHTERS.find(x => x.name === canonical);
  if (!f) throw new Error(`Unknown fighter ${name}`);
  return f;
};
