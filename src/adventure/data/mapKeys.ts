/**
 * Angry Birds 2–style Golden Rescue Keys placed directly along the winding
 * Adventure Map road between consecutive same-biome main levels.
 *
 * Walking over a reached key (or tapping it on the map) opens the Friend Rescue
 * picker so the player can choose ANY remaining caged friend to free first.
 * Every key redeems one friend permanently, and the 5 keys match the 5
 * unlockable friends one-to-one.
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, FighterDef } from '../types';
import { FIGHTERS, STARTING_FIGHTERS } from './fighters';

export interface MapKeyDef {
  id: string;
  /** Main level that must be cleared (≥1★) to reach this Golden Key */
  afterLevel: string;
  /** Next consecutive main level in the same biome */
  beforeLevel: string;
  /** Default friend chosen by dev/test helpers when pre-populating saves */
  defaultFighter: CharacterName;
  /** Short regional label shown in the rescue modal header */
  location: string;
}

/**
 * 13 Golden Keys along Worlds 1–5, always between two consecutive main nodes
 * in the same biome (never spanning a biome banner), matching the 13 rescuable
 * friends one-to-one:
 *   Worlds 1–2 (keys 1–4): unchanged early onboarding cadence
 *   World 3 (keys 5–7): 3-5↔3-6, 3-7↔3-8, 3-9↔3-10
 *   World 4 (keys 8–11): 4-2↔4-3, 4-5↔4-6, 4-8↔4-9, 4-10↔4-11
 *   World 5 (keys 12–13): 5-1↔5-2, 5-3↔5-4 (all 14 crew ready before 5-5 Boss!)
 */
export const MAP_KEYS: readonly MapKeyDef[] = [
  { id: 'key-1', afterLevel: '1-4', beforeLevel: '1-5', defaultFighter: 'Sly Fox', location: 'Sunny Meadow Glade' },
  { id: 'key-2', afterLevel: '1-9', beforeLevel: '1-10', defaultFighter: 'Corgi', location: 'Meadow Overlook' },
  { id: 'key-3', afterLevel: '2-5', beforeLevel: '2-6', defaultFighter: 'Panda', location: 'Whispering Woods' },
  { id: 'key-4', afterLevel: '2-9', beforeLevel: '2-10', defaultFighter: 'Emperor Penguin', location: 'Deep Thicket' },
  { id: 'key-5', afterLevel: '3-5', beforeLevel: '3-6', defaultFighter: 'Axolotl', location: 'Ember Canyon' },
  { id: 'key-6', afterLevel: '3-7', beforeLevel: '3-8', defaultFighter: 'Cairn Turtle', location: 'Canyon Quarry' },
  { id: 'key-7', afterLevel: '3-9', beforeLevel: '3-10', defaultFighter: 'Cinder Drake', location: 'Volcanic Rim' },
  { id: 'key-8', afterLevel: '4-2', beforeLevel: '4-3', defaultFighter: 'Prism Frog', location: 'Crystal Ridge' },
  { id: 'key-9', afterLevel: '4-5', beforeLevel: '4-6', defaultFighter: 'Bandit Raccoon', location: 'Frostbite Pass' },
  { id: 'key-10', afterLevel: '4-8', beforeLevel: '4-9', defaultFighter: 'Mimic Octopus', location: 'Glacier Hollow' },
  { id: 'key-11', afterLevel: '4-10', beforeLevel: '4-11', defaultFighter: 'Storm Jellyfish', location: "Dragon's Approach" },
  { id: 'key-12', afterLevel: '5-1', beforeLevel: '5-2', defaultFighter: 'Snap Viper', location: 'Starfall Outpost' },
  { id: 'key-13', afterLevel: '5-3', beforeLevel: '5-4', defaultFighter: 'March Hare', location: 'Starlight Ridge' },
];

export const getMapKey = (id: string): MapKeyDef | undefined => MAP_KEYS.find(k => k.id === id);

export const mapKeyAfter = (levelId: string): MapKeyDef | undefined =>
  MAP_KEYS.find(k => k.afterLevel === levelId);

export const mapKeyBetween = (afterLevelId: string, beforeLevelId: string): MapKeyDef | undefined =>
  MAP_KEYS.find(k => k.afterLevel === afterLevelId && k.beforeLevel === beforeLevelId);

/** True once the player has cleared (≥1★) the level immediately before this key. */
export const isMapKeyReached = (save: Pick<AdventureSave, 'stars'>, key: MapKeyDef): boolean =>
  (save.stars[key.afterLevel] ?? 0) >= 1;

/** True once this key has already been redeemed to rescue a friend. */
export const isMapKeyClaimed = (save: Partial<Pick<AdventureSave, 'claimedMapKeys'>>, key: MapKeyDef): boolean =>
  Boolean(save.claimedMapKeys?.[key.id]);

/** All friends still waiting in cages (in roster order). */
export const lockedFighters = (save: Pick<AdventureSave, 'unlockedFighters'>): FighterDef[] =>
  FIGHTERS.filter(f => !save.unlockedFighters.includes(f.name));

/** Non-starting friends (the 5 rescueable friends). */
export const RESCUABLE_FIGHTERS: readonly FighterDef[] = FIGHTERS.filter(
  f => !STARTING_FIGHTERS.includes(f.name)
);

/** Every Golden Key that has been reached, not yet claimed, and still has a caged friend to free. */
export const readyMapKeys = (
  save: Pick<AdventureSave, 'stars' | 'unlockedFighters'> & Partial<Pick<AdventureSave, 'claimedMapKeys'>>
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
