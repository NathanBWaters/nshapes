/**
 * Per-Weapon Evolutions barrel & convenience helpers.
 *
 * Exposes all 207 curated permanent & 1-shot per-weapon evolutions
 * (69 Armory weapons × 3 evolutions each) plus active-evolution resolution.
 */
import type { AppliedWeaponSwap, WeaponEvolutionDef } from '../types';
import { resolveWeaponEvolution } from '../swaps/resolve';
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
  resolveWeaponEvolution,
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
  opts?: {
    allowExplicitWhenEmptyUnlocked?: boolean;
    weaponSwaps?: readonly AppliedWeaponSwap[] | Readonly<Record<string, AppliedWeaponSwap>>;
  }
): WeaponEvolutionDef | undefined => {
  const unlockedSet = unlocked ? new Set(unlocked) : null;
  const isAllowed = (def: WeaponEvolutionDef | undefined): def is WeaponEvolutionDef =>
    !!def &&
    def.weaponId === weaponId &&
    (!unlockedSet || (opts?.allowExplicitWhenEmptyUnlocked && unlockedSet.size === 0) || unlockedSet.has(def.id));
  const withSwaps = (def: WeaponEvolutionDef | undefined): WeaponEvolutionDef | undefined =>
    def && opts?.weaponSwaps ? (resolveWeaponEvolution(def.id, opts.weaponSwaps) ?? def) : def;

  const pickedId =
    equipped && Object.prototype.hasOwnProperty.call(equipped, weaponId)
      ? equipped[weaponId]
      : undefined;
  if (pickedId) {
    const picked = WEAPON_EVOLUTION_MAP.get(pickedId);
    if (isAllowed(picked)) return withSwaps(picked);
  }

  const all = evolutionsForWeapon(weaponId);
  if (unlockedSet) {
    return withSwaps(all.find(e => unlockedSet.has(e.id)));
  }
  return withSwaps(all[0]);
};
