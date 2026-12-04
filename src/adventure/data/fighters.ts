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
    blurb: 'Speed demon: chain manual Sets inside 5s; every 4 Combo steps arms Hot Streak (+10 base & ×1.35) on your next manual Set.',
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
    blurb: 'Board shaper: fetches Card Power, Gold, and Holo cards, stamps Board Slot Power, and zooms the whole board clean.',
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
    blurb: 'Granite sculptor: petrifies 1 card into a Sticky Cairn to chisel across Sets for huge shatters, but unanchored Sets deal ×0.80 and neglected Cairns crumble.',
    passives: ['living_monument'],
    scalingPassives: ['cairn_tectonic_heirloom', 'cairn_bedrock_foundation', 'cairn_avalanche_quarry'],
  },
  {
    name: 'Cinder Drake',
    shortName: 'Drake',
    icon: 'lorc/dragon-head',
    signature: 'fighter_drake',
    blurb: 'Ember eater: turns fires into 8.5s live Embers to devour right before ash (+14 White-Hot & ×1.08/card), but cold Sets hit ×0.75 and expired Embers scorch slots.',
    passives: ['crucible_blaze'],
    scalingPassives: ['drake_white_hot_furnace', 'drake_ash_phoenix', 'drake_solar_flare'],
  },
  {
    name: 'Prism Frog',
    shortName: 'Prism',
    icon: 'lorc/frog',
    signature: 'fighter_prism',
    blurb: 'Chromatic virtuoso: climb higher differing-trait counts (1→2→3) for soaring multipliers and evo charges, but repeating the exact same diff count hits ×0.75.',
    passives: ['chromatic_ladder'],
    scalingPassives: ['frog_harmonic_crescendo', 'frog_four_trait_virtuoso', 'frog_spectrum_cascade'],
  },
  {
    name: 'Bandit Raccoon',
    shortName: 'Bandit',
    icon: 'delapouite/raccoon-head',
    signature: 'fighter_raccoon',
    blurb: 'Masked forger: hijacks Graces and a rechargeable Stamp so exact 1-trait-off near-misses hit as full +6 & ×1.15 Contraband Sets, but honest Sets pay tax and 2+-trait misses bust for 2♥!',
    passives: ['counterfeit_stamp'],
    scalingPassives: ['raccoon_compound_interest', 'raccoon_master_forger', 'raccoon_black_market_syndicate'],
  },
  {
    name: 'Mimic Octopus',
    shortName: 'Mimic',
    icon: 'lorc/octopus',
    signature: 'fighter_octopus',
    blurb: 'Sleight-of-hand cephalopod: your 3rd tapped card doubles all bonuses (×2) and newly dealt Mimic Shells flip blind (+7 & ×1.18, +14 tapped 3rd!), but plain 3rd taps hit ×0.80.',
    passives: ['three_shell_finale'],
    scalingPassives: ['octopus_grand_prestige', 'octopus_ink_mirror', 'octopus_kraken_choreography'],
  },
  {
    name: 'Storm Jellyfish',
    shortName: 'Storm',
    icon: 'lorc/jellyfish',
    signature: 'fighter_storm',
    blurb: 'Voltaic stormcaller: match All-Bolt cards to switch ON +1 extra trait (+7 & ×1.35) and a 10s storm timer — match unhinted before 10s or lose 1♥! All-Bolt again escalates to +2 traits (+14 & ×1.70) & +10s!',
    passives: ['voltaic_storm'],
    scalingPassives: ['jellyfish_eye_of_supercell', 'jellyfish_voltaic_conduit', 'jellyfish_tempest_conductor'],
  },
  {
    name: 'Snap Viper',
    shortName: 'Viper',
    icon: 'lorc/snake',
    signature: 'fighter_viper',
    blurb: 'Coiled ambush predator: waiting ramps attack power up to ×1.50, but after Set 1 you MUST land Set 2 within 3s or lose 1♥ — and a 3rd Set inside the 3s chain unleashes ×2.00!',
    passives: ['coiled_ambush'],
    scalingPassives: ['viper_neurotoxin_fangs', 'viper_serpent_parry', 'viper_hydra_shedding'],
  },
  {
    name: 'March Hare',
    shortName: 'Hare',
    icon: 'delapouite/rabbit',
    signature: 'fighter_hare',
    blurb: 'Beat-window conductor: match inside the pulsing emerald beat pocket (2.2s–4.4s) to climb Harmony (up to +10 & ×1.25) and double triggers, but rushing OR dragging hits ×0.75!',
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
