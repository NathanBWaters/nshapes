/**
 * Fighters (characters). A fighter brings no gear: its identity is its innate
 * passive(s) that change HOW you play (data/passives.ts). Charms are the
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
  Panda: '1-Heart 2×',
  'Emperor Penguin': 'Patient Sniper',
  'Cairn Turtle': 'Turtle Spot',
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
 * Intuitive, joyful starter fighters with zero `+/-` drawback penalties.
 * World 1 Golden Rescue Keys (`1-4`, `1-6`, `1-9`) surface ONLY these starters
 * so beginners never accidentally lock themselves into a complex penalty kit.
 */
export const BEGINNER_FRIENDLY_FIGHTERS: readonly CharacterName[] = [
  'Sly Fox',
  'Emperor Penguin',
  'Corgi',
  'Panda',
  'Axolotl',
] as const;

/**
 * High-complexity `+/-` drawback fighters introduced from World 2 onward
 * and clearly labeled with an `ADVANCED` badge in Friend Rescue.
 */
export const ADVANCED_FIGHTERS: ReadonlySet<CharacterName> = new Set<CharacterName>([
  'Cairn Turtle',
  'Ember Tiger',
  'Monkey',
  'Plump Pig',
  'Bandit Raccoon',
  'Sleepy Sloth',
  'Crafty Platypus',
  'Chill Capybara',
  'March Hare',
]);

/** True when a fighter carries a high-complexity `+/-` drawback passive. */
export const isAdvancedFighter = (name: CharacterName): boolean => ADVANCED_FIGHTERS.has(name);

/**
 * Rescuable fighters ordered from simplest to most complex for the Friend Rescue
 * modal: all 5 intuitive starters first (World 1 Rescue Keys), followed by the
 * 9 high-complexity `+/-` fighters (World 2+ Rescue Keys, labeled `ADVANCED`).
 */
export const FIGHTER_COMPLEXITY_ORDER: readonly CharacterName[] = [
  // Beginner-friendly starters (zero +/- drawbacks)
  'Sly Fox',
  'Emperor Penguin',
  'Corgi',
  'Panda',
  'Axolotl',
  // High-complexity +/- drawback fighters (World 2+ Rescue Keys)
  'Cairn Turtle',
  'Ember Tiger',
  'Monkey',
  'Plump Pig',
  'Bandit Raccoon',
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
    summary: 'Scrappy Brawler: hits harder when hurt and survives a knockout.',
    blurb: 'Scrappy brawler: +4 claw damage on every match, +3 per missing heart, a Wave-1 Shield (blocks any 1 hit), and Nine Lives.',
    passives: ['nine_lives', 'scrappy'],
  },
  {
    name: 'Sly Fox',
    shortName: 'Sly Fox',
    icon: 'caro-asercion/fox',
    signature: 'fighter_fire',
    summary: 'Speed Demon: powers up when you make matches quickly.',
    blurb: 'Speed demon: make manual matches within 6.5s to build Combo; every 3 Combo steps powers up your next manual match for +15 damage and ×1.5.',
    passives: ['combo', 'hot_streak'],
  },
  {
    name: 'Panda',
    shortName: 'Panda',
    icon: 'delapouite/panda',
    signature: 'fighter_grudge',
    summary: 'Last Stand: deals double damage when down to your final heart.',
    blurb: 'Last Stand brawler: while at 1 heart, you deal 2× damage — drop low early for huge hits, or live on the edge.',
    passives: ['last_stand'],
  },
  {
    name: 'Emperor Penguin',
    shortName: 'Penguin',
    icon: 'delapouite/penguin',
    signature: 'fighter_foresight',
    summary: 'Patient Sniper: hits harder when you take your time and slows enemies on Rainbow matches.',
    blurb: 'Patient sniper: wait 4s+ for +15 Patience bonus damage; Rainbow matches (all 3 colors) slow enemies & freeze timers for 2.5s in timed fights while Patience keeps ticking.',
    passives: ['patience', 'deep_freeze'],
  },
  {
    name: 'Corgi',
    shortName: 'Corgi',
    icon: 'delapouite/sitting-dog',
    signature: 'fighter_growth',
    summary: 'Board Shaper: fills the board with glowing bonus cards and refreshes it regularly.',
    blurb: 'Board shaper: creates glowing Power cards (+5 bonus damage) & shimmering Holo bonus cards on your board — matching bonus cards Fetches new ones, and every 5th match refreshes the board with a Shield!',
    passives: ['zoomies', 'fetch'],
  },
  {
    name: 'Axolotl',
    shortName: 'Axolotl',
    icon: 'caro-asercion/axolotl',
    signature: 'fighter_oracle',
    summary: 'Tide Counter-Striker: makes enemy attacks easier to counter and triggers bonus Echo matches.',
    blurb: 'Tide Counter-Striker: widens Perfect Parries (matching in the golden sweet spot of an enemy attack bar), splashes counter waves for Big Scoop, and fires Echo Matches.',
    passives: ['big_scoop', 'tidal_counter'],
  },
  {
    name: 'Cairn Turtle',
    shortName: 'Cairn',
    icon: 'lorc/turtle',
    signature: 'fighter_cairn',
    summary: 'Turtle Spot: grows a special board spot bigger every time you match on it, or shatters it if you skip it too many times.',
    blurb: 'Turtle spot: one board position has a Turtle icon starting at +10 damage; every match on it adds +10 damage to that spot. While active, matches without it deal 15% less — and 3 matches in a row without it shatter the spot for 2× its damage, ending both the spot and its penalty.',
    passives: ['living_monument'],
  },
  {
    name: 'Ember Tiger',
    shortName: 'Tiger',
    icon: 'delapouite/tiger-head',
    signature: 'fighter_drake',
    summary: 'Ember Chainer: lights a burning card after every match — keep catching them in time for bigger and bigger hits.',
    blurb: 'Ember chainer: every match lights 1 random Ember card for 8s. Match it anytime before time runs out for +15 damage, growing by +15 for each burn in a row (+15, +30, +45…) — skipping a live Ember deals 20% less and expired Embers turn into Ash Duds.',
    passives: ['crucible_blaze'],
  },
  {
    name: 'Plump Pig',
    shortName: 'Pig',
    icon: 'lorc/pig-face',
    signature: 'fighter_prism',
    summary: 'Color Climber: powers up when each match has more differing features than the last.',
    blurb: 'Color climber: make matches with more differing features in a row (1, then 2, then 3) for rising damage and evolution charge, but repeating the same count twice deals 15% less.',
    passives: ['chromatic_ladder'],
  },
  {
    name: 'Bandit Raccoon',
    shortName: 'Bandit',
    icon: 'delapouite/raccoon-head',
    signature: 'fighter_raccoon',
    summary: 'Masked Forger: turns close near-misses into bonus matches with a special stamp.',
    blurb: 'Masked forger: starts with a Stamp (recharges every 2 honest manual matches) that turns 1-feature near-misses into bonus Contraband matches (+12 and ×1.35), while honest matches deal 10% less and any un-forged mistake costs 2 hearts.',
    passives: ['counterfeit_stamp'],
  },
  {
    name: 'Crafty Platypus',
    shortName: 'Platypus',
    icon: 'ui/platypus',
    signature: 'fighter_octopus',
    summary: 'Memory Trickster: flips fresh cards face-down for big bonus hits if you remember them.',
    blurb: 'Memory trickster: after every match, 1 new card flashes face-up for 2.5s before flipping face-down. Matching a face-down card deals ×1.30 and adds +30% per consecutive face-down match (resets if skipped).',
    passives: ['three_shell_finale'],
  },
  {
    name: 'Chill Capybara',
    shortName: 'Capybara',
    icon: 'caro-asercion/capybara',
    signature: 'fighter_storm',
    summary: 'Storm Caller: matches all-bolt cards to summon a storm that adds extra features for huge hits.',
    blurb: 'Storm caller: match all Bolts to start a 9s Storm (+1 board feature like Shading for up to ×5 damage), and match all Bolts again for a 2nd feature like Background Color (up to ×30) and +9s — calm matches deal 15% less, and failing to match unhinted in 9s costs 1 heart.',
    passives: ['voltaic_storm'],
  },
  {
    name: 'Sleepy Sloth',
    shortName: 'Sloth',
    icon: 'caro-asercion/sloth',
    signature: 'fighter_viper',
    summary: 'Ambush Napper: waits to charge up a big match, then chains fast follow-up matches.',
    blurb: 'Ambush napper: waiting up to 7.5s boosts your next match up to ×1.5, then you must land a 2nd match within 4.5s (×1.25) or lose 1 heart (non-lethal at 1 heart) — and a 3rd match within 4.5s hits for ×2.',
    passives: ['coiled_ambush'],
  },
  {
    name: 'March Hare',
    shortName: 'Hare',
    icon: 'delapouite/rabbit',
    signature: 'fighter_hare',
    summary: 'Rhythm Conductor: powers up when you make matches in a steady beat.',
    blurb: 'Rhythm conductor: match inside the pulsing beat window (1.8s–5.2s) to build Harmony for rising damage and doubled next weapon triggers every 2nd beat at Peak Harmony (4+ stacks), while rushing or dragging deals 15% less and resets.',
    passives: ['four_four_pocket'],
  },
  {
    name: 'Monkey',
    shortName: 'Monkey',
    icon: 'lorc/monkey',
    signature: 'fighter_monkey',
    summary: 'Tap-Order Trickster: makes the last card you tap in a match worth way more than the rest.',
    blurb: 'Tap-Order Trickster: your 1st and 2nd selected cards are worth half (0.5×), while your 3rd selected card is worth triple (3×) — save your best Power, Holo, or Gold card for last!',
    passives: ['third_card_crown'],
  },
];

export const STARTING_FIGHTERS: CharacterName[] = ['Orange Tabby'];

export const getFighter = (name: string): FighterDef => {
  const canonical = normalizeFighterName(name);
  const f = FIGHTERS.find(x => x.name === canonical);
  if (!f) throw new Error(`Unknown fighter ${name}`);
  return f;
};
