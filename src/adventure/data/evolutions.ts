/**
 * Per-Weapon Evolutions barrel & convenience helpers.
 *
 * Exposes all 180 curated permanent/ascending & 1-shot per-weapon evolutions
 * (60 Armory weapons × 3 evolutions each) plus active-evolution resolution.
 */
import type { WeaponEvolutionDef } from '../types';
import {
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  defaultEvolutionForWeapon,
  evolutionConditionShort,
  evolutionConditionText,
  evolutionShortVerb,
  evolutionsForWeapon,
  formatEvolutionConditionShort,
  formatEvolutionConditionText,
  getWeaponEvolution,
  isWeaponEvolutionId,
} from './weaponEvolutions';

export {
  EVOLUTION_COUNT,
  EVOLUTION_WEAPON_COUNT,
  WEAPON_EVOLUTIONS,
  WEAPON_EVOLUTION_MAP,
  defaultEvolutionForWeapon,
  evolutionConditionShort,
  evolutionConditionText,
  evolutionShortVerb,
  evolutionsForWeapon,
  formatEvolutionConditionShort,
  formatEvolutionConditionText,
  getWeaponEvolution,
  isWeaponEvolutionId,
};

/** Canonical alias map for any legacy or draft per-weapon evolution slugs. */
export const LEGACY_EVOLUTION_ID_MAP: Readonly<Record<string, string>> = {
  'ice-block:glacial-refill': 'ice-block:glacier-clock',
  'ice-block:steam-shatter': 'ice-block:cryo-prism',
  'ice-block:frozen-echo-bank': 'ice-block:absolute-zero',
  'greedy-chest:gilded-expansion': 'greedy-chest:treasure-hunt',
  'greedy-chest:wipe-treasure': 'greedy-chest:kings-vault',
};

/** Resolve any legacy/draft evolution slug to its canonical ID (prototype-safe). */
export const normalizeLegacyEvolutionId = (id: string): string =>
  Object.prototype.hasOwnProperty.call(LEGACY_EVOLUTION_ID_MAP, id) ? LEGACY_EVOLUTION_ID_MAP[id] : id;

/**
 * Resolve the active evolution definition for `weaponId` given an equipped map and
 * optional unlocked list. In Adventure Mode, only unlocked evolutions may arm;
 * when `unlocked` is omitted (e.g., Starfall Summit), falls back to Slot A.
 */
export const resolvedEquippedEvolution = (
  weaponId: string,
  equipped?: Readonly<Record<string, string>>,
  unlocked?: readonly string[],
  opts?: { allowExplicitWhenEmptyUnlocked?: boolean }
): WeaponEvolutionDef | undefined => {
  const unlockedSet = unlocked ? new Set(unlocked) : null;
  const isAllowed = (def: WeaponEvolutionDef | undefined): def is WeaponEvolutionDef =>
    !!def &&
    def.weaponId === weaponId &&
    (!unlockedSet || (opts?.allowExplicitWhenEmptyUnlocked && unlockedSet.size === 0) || unlockedSet.has(def.id));

  const pickedId =
    equipped && Object.prototype.hasOwnProperty.call(equipped, weaponId)
      ? equipped[weaponId]
      : undefined;
  if (pickedId) {
    const picked = WEAPON_EVOLUTION_MAP.get(pickedId);
    if (isAllowed(picked)) return picked;
  }

  const all = evolutionsForWeapon(weaponId);
  if (unlockedSet) {
    return all.find(e => unlockedSet.has(e.id));
  }
  return all[0];
};
