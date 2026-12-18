/**
 * Golden Rescue Keys placed directly ON key Adventure Map battle nodes
 * so winning those fights carries real rescue stakes!
 *
 * Clearing the battle node awards its Golden Key and opens the Friend Rescue
 * picker so the player can choose which caged friend to free.
 * Every key redeems one friend permanently, and the 14 keys match the 14
 * rescuable friends one-to-one.
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, FighterDef } from '../types';
import { FIGHTERS, STARTING_FIGHTERS, isAdvancedFighter, sortLockedFightersByComplexity } from './fighters';

export interface MapKeyDef {
  id: string;
  /** Battle node that holds this Golden Key (must be cleared ≥1★ to claim it) */
  afterLevel: string;
  /** Next consecutive main level in the same biome */
  beforeLevel: string;
  /** Default friend chosen by dev/test helpers when pre-populating saves */
  defaultFighter: CharacterName;
  /** Short regional label shown in the rescue modal header */
  location: string;
}

/**
 * 14 Golden Keys evenly paced across Worlds 1–5 (3 / 3 / 3 / 3 / 2, zero back-to-back stages),
 * matching the 14 rescuable friends one-to-one so every Golden Key lets you free any locked friend:
 *   World 1 (keys 1–3): 1-4, 1-6, 1-9
 *   World 2 (keys 4–6): 2-3, 2-6, 2-9
 *   World 3 (keys 7–9): 3-3, 3-6, 3-9
 *   World 4 (keys 10–12): 4-3, 4-6, 4-9
 *   World 5 (keys 13–14): 5-1, 5-3 (all 15 crew ready before the World 5 Overlord fork!)
 */
export const MAP_KEYS: readonly MapKeyDef[] = [
  { id: 'key-1', afterLevel: '1-4', beforeLevel: '1-5', defaultFighter: 'Sly Fox', location: 'Sunny Meadow Glade' },
  { id: 'key-2', afterLevel: '1-6', beforeLevel: '1-7', defaultFighter: 'Corgi', location: 'Bloom Hill' },
  { id: 'key-3', afterLevel: '1-9', beforeLevel: '1-10', defaultFighter: 'Panda', location: 'Meadow Overlook' },
  { id: 'key-4', afterLevel: '2-3', beforeLevel: '2-4', defaultFighter: 'Emperor Penguin', location: 'Crash-Site Canopy' },
  { id: 'key-5', afterLevel: '2-6', beforeLevel: '2-7', defaultFighter: 'Axolotl', location: 'Crash-Site Woods' },
  { id: 'key-6', afterLevel: '2-9', beforeLevel: '2-10', defaultFighter: 'Cairn Turtle', location: 'Saucer Launchpad' },
  { id: 'key-7', afterLevel: '3-3', beforeLevel: '3-4', defaultFighter: 'Ember Tiger', location: 'S.S. Galaxy Noggin' },
  { id: 'key-8', afterLevel: '3-6', beforeLevel: '3-7', defaultFighter: 'Plump Pig', location: 'Starship Hull Bay' },
  { id: 'key-9', afterLevel: '3-9', beforeLevel: '3-10', defaultFighter: 'Bandit Raccoon', location: 'Warp Bridge Deck' },
  { id: 'key-10', afterLevel: '4-3', beforeLevel: '4-4', defaultFighter: 'Crafty Platypus', location: 'Planet Noggin-9' },
  { id: 'key-11', afterLevel: '4-6', beforeLevel: '4-7', defaultFighter: 'Chill Capybara', location: 'Crystal Crater' },
  { id: 'key-12', afterLevel: '4-9', beforeLevel: '4-10', defaultFighter: 'Sleepy Sloth', location: 'Citadel Approach' },
  { id: 'key-13', afterLevel: '5-1', beforeLevel: '5-2', defaultFighter: 'March Hare', location: 'Citadel Courtyard' },
  { id: 'key-14', afterLevel: '5-3', beforeLevel: '5-4', defaultFighter: 'Monkey', location: 'Overlord Hall' },
];

export const getMapKey = (id: string): MapKeyDef | undefined => MAP_KEYS.find(k => k.id === id);

export const mapKeyAfter = (levelId: string): MapKeyDef | undefined =>
  MAP_KEYS.find(k => k.afterLevel === levelId);

/** Semantic alias: the Golden Key anchored directly on battle node `levelId`. */
export const mapKeyOnLevel = mapKeyAfter;

export const mapKeyBetween = (afterLevelId: string, beforeLevelId: string): MapKeyDef | undefined =>
  MAP_KEYS.find(k => k.afterLevel === afterLevelId && k.beforeLevel === beforeLevelId);

/** True once the player has cleared the level immediately before this key. */
export const isMapKeyReached = (
  save: Pick<AdventureSave, 'stars'> & Partial<Pick<AdventureSave, 'clearedLevels'>>,
  key: MapKeyDef
): boolean => Boolean(save.clearedLevels?.includes(key.afterLevel) || (save.stars[key.afterLevel] ?? 0) >= 1);

/** True once this key has already been redeemed to rescue a friend. */
export const isMapKeyClaimed = (save: Partial<Pick<AdventureSave, 'claimedMapKeys'>>, key: MapKeyDef): boolean =>
  Boolean(save.claimedMapKeys?.[key.id]);

/** True when a Golden Key belongs to World 1 (`1-4`, `1-6`, `1-9`), which gates out `+/-` advanced fighters. */
export const isWorld1RescueKey = (key: Pick<MapKeyDef, 'afterLevel'>): boolean =>
  key.afterLevel.startsWith('1-');

/** All friends still waiting in cages (in roster order). */
export const lockedFighters = (save: Pick<AdventureSave, 'unlockedFighters'>): FighterDef[] =>
  FIGHTERS.filter(f => !save.unlockedFighters.includes(f.name));

/**
 * Locked fighters eligible to be rescued by `key`, sorted in complexity order.
 * World 1 Rescue Keys (`1-4`, `1-6`, `1-9`) surface ONLY intuitive beginner-friendly
 * starters (zero `+/-` drawbacks) while any remain locked, protecting new players
 * from accidentally rescuing complex penalty fighters like Plump Pig early.
 */
export const lockedFightersForKey = (
  save: Pick<AdventureSave, 'unlockedFighters'>,
  key?: Pick<MapKeyDef, 'afterLevel'> | null
): FighterDef[] => {
  const ordered = sortLockedFightersByComplexity(lockedFighters(save));
  if (key && isWorld1RescueKey(key)) {
    const beginnerOnly = ordered.filter(f => !isAdvancedFighter(f.name));
    if (beginnerOnly.length > 0) return beginnerOnly;
  }
  return ordered;
};

/** Non-starting friends (all 14 rescuable friends). */
export const RESCUABLE_FIGHTERS: readonly FighterDef[] = FIGHTERS.filter(
  f => !STARTING_FIGHTERS.includes(f.name)
);

/** Every Golden Key that has been reached, not yet claimed, and still has a caged friend to free. */
export const readyMapKeys = (
  save: Pick<AdventureSave, 'stars' | 'unlockedFighters'> & Partial<Pick<AdventureSave, 'claimedMapKeys' | 'clearedLevels'>>
): MapKeyDef[] => {
  if (lockedFighters(save).length === 0) return [];
  return MAP_KEYS.filter(k => isMapKeyReached(save, k) && !isMapKeyClaimed(save, k));
};

/** The next unclaimed Golden Key along the map (reached or upcoming). */
export const nextMapKeyFor = (
  save?: Partial<Pick<AdventureSave, 'stars' | 'claimedMapKeys'>>
): MapKeyDef | undefined => {
  if (!save) return MAP_KEYS[0];
  return MAP_KEYS.find(k => !isMapKeyClaimed(save, k));
};
