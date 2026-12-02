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
 * [GP-14] Orange Tabby baseline buff constants — keeps starter punchy at full HP
 * (+4 claw dmg on every Set + free 1-hit Wave-1 Shield) while sharpening
 * the iconic low-HP comeback (+3 dmg per missing heart).
 */
export const ORANGE_TABBY_BASELINE = {
  scrappyBase: 4,
  scrappyPerHeart: 3,
  wave1PounceShield: 1,
} as const;

/** Friendly playstyle callout badges for the Friend Rescue modal picker ([GP-14]). */
export const FIGHTER_RESCUE_BADGES: Readonly<Partial<Record<CharacterName, string>>> = {
  Axolotl: 'Tidal Counter',
  Corgi: 'Board Master',
  'Sly Fox': 'Speed Combo',
  Panda: 'Shield Bruiser',
  'Emperor Penguin': 'Deliberate Sniper',
};

export const FIGHTERS: FighterDef[] = [
  {
    name: 'Orange Tabby',
    icon: 'lorc/cat',
    signature: 'fighter_healing',
    blurb: 'Scrappy brawler: +4 claw damage on every Set, +3 per missing heart, a Wave-1 Shield (blocks any 1 hit), and Nine Lives.',
    passives: ['nine_lives', 'scrappy'],
  },
  {
    name: 'Sly Fox',
    icon: 'caro-asercion/fox',
    signature: 'fighter_fire',
    blurb: 'Speed demon: chain manual Sets inside 5s; every 4 Combo steps arms Hot Streak (+10 base & ×1.35) on your next manual Set.',
    passives: ['combo', 'hot_streak'],
  },
  {
    name: 'Panda',
    icon: 'delapouite/panda',
    signature: 'fighter_grace',
    blurb: 'Shield bruiser: starts each wave with 1 Overshield; losing a heart or blocking a hit with Shield builds Grudge for a huge counter-Set.',
    passives: ['grudge', 'thick_hide'],
  },
  {
    name: 'Emperor Penguin',
    icon: 'delapouite/penguin',
    signature: 'fighter_foresight',
    blurb: 'Deliberate sniper: wait 5s+ for Patience bonus damage, and freeze the clock with Rainbow Strikes while Patience keeps ticking.',
    passives: ['patience', 'deep_freeze'],
  },
  {
    name: 'Corgi',
    icon: 'delapouite/sitting-dog',
    signature: 'fighter_growth',
    blurb: 'Board shaper: fetches Card Power, Gold, and Holo cards, stamps Board Slot Power, and zooms the whole board clean.',
    passives: ['zoomies', 'fetch'],
  },
  {
    name: 'Axolotl',
    icon: 'caro-asercion/axolotl',
    signature: 'fighter_oracle',
    blurb: 'Tide counter-striker: widens Perfect Parries, splashes counter waves that surge Big Scoop, and triggers Echo Sets.',
    passives: ['big_scoop', 'tidal_counter'],
  },
];

export const STARTING_FIGHTERS: CharacterName[] = ['Orange Tabby'];

export const getFighter = (name: string): FighterDef => {
  const canonical = normalizeFighterName(name);
  const f = FIGHTERS.find(x => x.name === canonical);
  if (!f) throw new Error(`Unknown fighter ${name}`);
  return f;
};
