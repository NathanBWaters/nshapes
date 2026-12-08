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
  'Ember Tiger': 'Ember Harvester',
  'Plump Pig': 'Chromatic Climber',
  'Bandit Raccoon': 'Contraband Forger',
  'Crafty Platypus': 'Shell Game',
  'Chill Capybara': 'Voltaic Stormcaller',
  'Sleepy Sloth': 'Slow Stretch',
  'March Hare': 'Beat Conductor',
  Monkey: '3rd-Card 3×',
};

/**
 * Rescuable fighters ordered from simplest to most complex for the curated
 * 3-at-a-time Friend Rescue modal. The first Golden Key always offers Sly Fox,
 * Emperor Penguin, and Corgi, and each next key reveals the next simplest friends.
 */
export const FIGHTER_COMPLEXITY_ORDER: readonly CharacterName[] = [
  'Sly Fox',
  'Emperor Penguin',
  'Corgi',
  'Cairn Turtle',
  'Panda',
  'Bandit Raccoon',
  'Monkey',
  'Axolotl',
  'Ember Tiger',
  'Plump Pig',
  'Sleepy Sloth',
  'Crafty Platypus',
  'Chill Capybara',
  'March Hare',
] as const;

const COMPLEXITY_RANK = new Map<CharacterName, number>(
  FIGHTER_COMPLEXITY_ORDER.map((name, idx) => [name, idx])
);

/** Sort remaining locked fighters from simplest to most complex per `FIGHTER_COMPLEXITY_ORDER`. */
export const sortLockedFightersByComplexity = (locked: readonly FighterDef[]): FighterDef[] =>
  [...locked].sort(
    (a, b) => (COMPLEXITY_RANK.get(a.name) ?? 999) - (COMPLEXITY_RANK.get(b.name) ?? 999)
  );

export const FIGHTERS: FighterDef[] = [
  {
    name: 'Orange Tabby',
    shortName: 'Tabby',
    icon: 'lorc/cat',
    signature: 'fighter_healing',
    blurb: 'Scrappy brawler: +4 claw damage on every match, +3 per missing heart, a Wave-1 Shield (blocks any 1 hit), and Nine Lives.',
    passives: ['nine_lives', 'scrappy'],
    scalingPassives: ['tabby_scar_ledger', 'tabby_demolition_fervor', 'tabby_cataclysm_purr'],
  },
  {
    name: 'Sly Fox',
    shortName: 'Sly Fox',
    icon: 'caro-asercion/fox',
    signature: 'fighter_fire',
    blurb: 'Speed demon: make manual matches within 6s to build Combo; every 3 Combo steps powers up your next manual match for +10 damage and ×1.35.',
    passives: ['combo', 'hot_streak'],
    scalingPassives: ['fox_afterburner', 'fox_wildfire_sly', 'fox_phantom_heist'],
  },
  {
    name: 'Panda',
    shortName: 'Panda',
    icon: 'delapouite/panda',
    signature: 'fighter_grace',
    blurb: 'Shield bruiser: starts each wave with 1 Overshield; losing a heart or blocking a hit with Shield builds Grudge for a huge counter-match.',
    passives: ['grudge', 'thick_hide'],
    scalingPassives: ['panda_iron_karma', 'panda_seismic_weight', 'panda_zen_counterweight'],
  },
  {
    name: 'Emperor Penguin',
    shortName: 'Penguin',
    icon: 'delapouite/penguin',
    signature: 'fighter_foresight',
    blurb: 'Deliberate sniper: wait 5s+ for Patience bonus damage; Rainbow matches (all 3 colors) slow enemies & freeze timers in timed fights while Patience keeps ticking.',
    passives: ['patience', 'deep_freeze'],
    scalingPassives: ['penguin_glacial_epoch', 'penguin_aurora_refraction', 'penguin_permafrost_canvas'],
  },
  {
    name: 'Corgi',
    shortName: 'Corgi',
    icon: 'delapouite/sitting-dog',
    signature: 'fighter_growth',
    blurb: 'Board shaper: creates glowing Power cards (+5 bonus damage) & shimmering Holo bonus cards on your board — matching bonus cards Fetches new ones, and every 5th match refreshes the board with a Shield!',
    passives: ['zoomies', 'fetch'],
    scalingPassives: ['corgi_royal_kennel', 'corgi_golden_retriever', 'corgi_zoomies_overdrive'],
  },
  {
    name: 'Axolotl',
    shortName: 'Axolotl',
    icon: 'caro-asercion/axolotl',
    signature: 'fighter_oracle',
    blurb: 'Tide counter-striker: widens Perfect Parries (matching in the golden sweet spot of an enemy attack bar), splashes counter waves for Big Scoop, and fires Echo Matches.',
    passives: ['big_scoop', 'tidal_counter'],
    scalingPassives: ['axolotl_abyssal_undertow', 'axolotl_coral_network', 'axolotl_prophetic_tide'],
  },
  {
    name: 'Cairn Turtle',
    shortName: 'Cairn',
    icon: 'lorc/turtle',
    signature: 'fighter_cairn',
    blurb: 'Stone sculptor: turns a card into a Sticky Cairn that grows stronger each time you match it, then shatters in a 2×2 blast. Matches without a Cairn deal 20% less, and ignored Cairns crumble.',
    passives: ['living_monument'],
    scalingPassives: ['cairn_tectonic_heirloom', 'cairn_bedrock_foundation', 'cairn_avalanche_quarry'],
  },
  {
    name: 'Ember Tiger',
    shortName: 'Tiger',
    icon: 'delapouite/tiger-head',
    signature: 'fighter_drake',
    blurb: 'Ember eater: every match lights an Ember that turns White-Hot right before burning out for big bonus damage, but skipping live Embers deals 25% less and expired Embers block spots.',
    passives: ['crucible_blaze'],
    scalingPassives: ['drake_white_hot_furnace', 'drake_ash_phoenix', 'drake_solar_flare'],
  },
  {
    name: 'Plump Pig',
    shortName: 'Pig',
    icon: 'lorc/pig-face',
    signature: 'fighter_prism',
    blurb: 'Color climber: make matches with more differing features in a row (1, then 2, then 3) for rising damage and evolution charge, but repeating the same count twice deals 25% less.',
    passives: ['chromatic_ladder'],
    scalingPassives: ['frog_harmonic_crescendo', 'frog_four_trait_virtuoso', 'frog_spectrum_cascade'],
  },
  {
    name: 'Bandit Raccoon',
    shortName: 'Bandit',
    icon: 'delapouite/raccoon-head',
    signature: 'fighter_raccoon',
    blurb: 'Masked forger: starts with 2 Graces and a Stamp that turns 1-feature near-misses into bonus Contraband matches (+6 and ×1.15), but honest matches deal 20% less and bigger mistakes cost 2 hearts.',
    passives: ['counterfeit_stamp'],
    scalingPassives: ['raccoon_compound_interest', 'raccoon_master_forger', 'raccoon_black_market_syndicate'],
  },
  {
    name: 'Crafty Platypus',
    shortName: 'Platypus',
    icon: 'ui/platypus',
    signature: 'fighter_octopus',
    blurb: 'Memory trickster: after every match, 1 new card flashes face-up for 2.5s before flipping face-down. Matching a face-down card deals ×1.30 and adds +30% per consecutive face-down match (resets if skipped).',
    passives: ['three_shell_finale'],
    scalingPassives: ['octopus_grand_prestige', 'octopus_ink_mirror', 'octopus_kraken_choreography'],
  },
  {
    name: 'Chill Capybara',
    shortName: 'Capybara',
    icon: 'caro-asercion/capybara',
    signature: 'fighter_storm',
    blurb: 'Storm caller: match all Bolts to start a 10s Storm that turns on Shading for big damage, and match all Bolts again to add Background Color — make an unhinted match in 10s or lose 1 heart.',
    passives: ['voltaic_storm'],
    scalingPassives: ['jellyfish_eye_of_supercell', 'jellyfish_voltaic_conduit', 'jellyfish_tempest_conductor'],
  },
  {
    name: 'Sleepy Sloth',
    shortName: 'Sloth',
    icon: 'caro-asercion/sloth',
    signature: 'fighter_viper',
    blurb: 'Ambush napper: waiting up to 9.5s boosts your next match up to ×1.5, then you must land a 2nd match within 3s or lose 1 heart — and a 3rd match within 3s hits for ×2.',
    passives: ['coiled_ambush'],
    scalingPassives: ['viper_neurotoxin_fangs', 'viper_serpent_parry', 'viper_hydra_shedding'],
  },
  {
    name: 'March Hare',
    shortName: 'Hare',
    icon: 'delapouite/rabbit',
    signature: 'fighter_hare',
    blurb: 'Rhythm conductor: match inside the pulsing beat window (2.2s–4.4s) to build Harmony for rising damage and doubled triggers at Peak Harmony (4+ stacks), but rushing or dragging deals 25% less and resets.',
    passives: ['four_four_pocket'],
    scalingPassives: ['hare_symphonic_crescendo', 'hare_double_time_echo', 'hare_fermata_overture'],
  },
  {
    name: 'Monkey',
    shortName: 'Monkey',
    icon: 'lorc/monkey',
    signature: 'fighter_monkey',
    blurb: 'Tap-order trickster: your 1st and 2nd selected cards are worth half (0.5×), while your 3rd selected card is worth triple (3×) — save your best Power, Holo, or Gold card for last!',
    passives: ['third_card_crown'],
    scalingPassives: ['monkey_golden_finale', 'monkey_bounty_king', 'monkey_trickster_hoard'],
  },
];

export const STARTING_FIGHTERS: CharacterName[] = ['Orange Tabby'];

export const getFighter = (name: string): FighterDef => {
  const canonical = normalizeFighterName(name);
  const f = FIGHTERS.find(x => x.name === canonical);
  if (!f) throw new Error(`Unknown fighter ${name}`);
  return f;
};
