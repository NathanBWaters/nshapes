/**
 * Per-Weapon Timed Evolutions barrel & convenience helpers.
 *
 * Replaces legacy 2-weapon pair recipes (`evolutionPairs.ts`) with 192 bespoke
 * per-weapon timed evolutions (60 Armory weapons × 3 evolutions each).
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

  const pickedId = equipped?.[weaponId];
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
