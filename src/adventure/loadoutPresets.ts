/** Armory Loadout Presets (3 persistent MMKV slots) & belt slot reordering. */
import type { CharacterName, Weapon } from '@/types';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { normalizeLegacyEvolutionId } from './data/evolutions';
import { getWeaponEvolution } from './data/weaponEvolutions';
import {
  EVOLUTION_TRIGGER_GROUPS, EVOLUTION_TRIGGER_GROUP_MAP, EVOLUTION_TRIGGER_META,
  countEvolutionTriggersInPool, expandEvolutionTriggerGroups, isEvolutionTriggerGroupActive,
  matchArmoryWeaponEvolutionTriggers, selectEvolutionTriggerGroupAll, toggleEvolutionTriggerGroup,
  toggleEvolutionTriggerSub, type EvolutionTriggerDef, type EvolutionTriggerFilterToken,
  type EvolutionTriggerGroupDef, type EvolutionTriggerGroupId, type EvolutionTriggerId,
  type EvolutionTriggerMatchMode,
} from './data/evolutionTriggers';
import {
  autoBuildLoadout, charmSlotsOf, fightCharms,
  filterAndSortArmoryDetailed as baseFilterAndSortArmoryDetailed,
  isSynergyGroupActive, matchArmoryWeaponSynergies, selectSynergyGroupAll, toggleSynergyFilterGroup,
  toggleSynergySubAttr, type ArmoryFilterMatch as BaseArmoryFilterMatch,
  type ArmoryFilterOptions as BaseArmoryFilterOptions, type ArmoryQuickFilter,
  type ArmorySortMode, type AutoBuildResult, type SynergyFilterToken, type SynergyMatchMode,
} from './loadout';
import type { AdventureSave } from './types';

export interface ArmoryFilterOptions extends BaseArmoryFilterOptions {
  /** Multi-select Evolution Trigger filter tokens (groups and/or sub-triggers) */
  evolutionTriggerFilters?: readonly EvolutionTriggerFilterToken[];
  /** `'any'` (default) matches union of selected evolution triggers; `'all'` requires every selected trigger */
  evolutionTriggerMatchMode?: EvolutionTriggerMatchMode;
}

export interface ArmoryFilterMatch extends BaseArmoryFilterMatch {
  /** Evolution IDs on this weapon that specifically match the active evolution trigger filter */
  matchingTriggerEvoIds: string[];
}

/** Armory filter & sort pipeline combining Effects (`synergyFilters`) and Evolution Triggers (`evolutionTriggerFilters`). */
export const filterAndSortArmoryDetailed = (
  save: AdventureSave,
  options: ArmoryFilterOptions
): ArmoryFilterMatch[] => {
  const baseMatches = baseFilterAndSortArmoryDetailed(save, options);
  const triggerFilters = options.evolutionTriggerFilters ?? [];
  if (triggerFilters.length === 0) {
    return baseMatches.map(m => ({ ...m, matchingTriggerEvoIds: [] }));
  }

  const hasEffectFilters = (options.synergyFilters?.length ?? 0) > 0;
  const triggerMatchMode: EvolutionTriggerMatchMode = options.evolutionTriggerMatchMode ?? 'any';
  const unlockedEvoSet = new Set(save.unlockedWeaponEvolutions ?? []);
  const out: ArmoryFilterMatch[] = [];

  for (const m of baseMatches) {
    const triggerMatch = matchArmoryWeaponEvolutionTriggers(
      m.weapon.id,
      triggerFilters,
      triggerMatchMode,
      unlockedEvoSet
    );
    if (!triggerMatch.matches) continue;

    if (!hasEffectFilters) {
      out.push({
        weapon: m.weapon,
        baseMatches: false,
        matchingEvoIds: triggerMatch.matchingEvoIds,
        matchingTriggerEvoIds: triggerMatch.matchingEvoIds,
      });
    } else if (m.baseMatches) {
      out.push({
        weapon: m.weapon,
        baseMatches: true,
        matchingEvoIds: Array.from(new Set([...m.matchingEvoIds, ...triggerMatch.matchingEvoIds])),
        matchingTriggerEvoIds: triggerMatch.matchingEvoIds,
      });
    } else {
      // Effect filter only matched specific evolutions; require the same evolution to also match the trigger filter.
      const synEvoSet = new Set(m.matchingEvoIds);
      const overlap = triggerMatch.matchingEvoIds.filter(eid => synEvoSet.has(eid));
      if (overlap.length === 0) continue;
      out.push({
        weapon: m.weapon,
        baseMatches: false,
        matchingEvoIds: overlap,
        matchingTriggerEvoIds: overlap,
      });
    }
  }
  return out;
};

export const filterAndSortArmory = (
  save: AdventureSave,
  options: ArmoryFilterOptions
): Weapon[] => filterAndSortArmoryDetailed(save, options).map(m => m.weapon);

export {
  EVOLUTION_TRIGGER_GROUPS, EVOLUTION_TRIGGER_GROUP_MAP, EVOLUTION_TRIGGER_META,
  autoBuildLoadout, countEvolutionTriggersInPool, expandEvolutionTriggerGroups,
  isEvolutionTriggerGroupActive, isSynergyGroupActive, matchArmoryWeaponEvolutionTriggers,
  matchArmoryWeaponSynergies, selectEvolutionTriggerGroupAll, selectSynergyGroupAll,
  toggleEvolutionTriggerGroup, toggleEvolutionTriggerSub, toggleSynergyFilterGroup, toggleSynergySubAttr,
  type ArmoryQuickFilter, type ArmorySortMode, type AutoBuildResult,
  type EvolutionTriggerDef, type EvolutionTriggerFilterToken, type EvolutionTriggerGroupDef,
  type EvolutionTriggerGroupId, type EvolutionTriggerId, type EvolutionTriggerMatchMode,
  type SynergyFilterToken, type SynergyMatchMode,
};

export const PRESET_SLOT_COUNT = 3;
export const DEFAULT_PRESET_NAMES = ['Burst', 'Survival', 'Farm'] as const;
const PRESETS_STORAGE_KEY = 'adventure_v2_loadout_presets';

export interface LoadoutPreset {
  slot: 0 | 1 | 2; name: string; fighter: CharacterName; charms: string[];
  equippedEvolutions?: Record<string, string>; savedAt: number;
}

const emptyPresetSlots = (): (LoadoutPreset | null)[] => [null, null, null];
const isValidPresetSlot = (slot: number): slot is 0 | 1 | 2 =>
  Number.isInteger(slot) && slot >= 0 && slot < PRESET_SLOT_COUNT;

const sanitizeEquippedEvos = (raw: unknown): Record<string, string> | undefined => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k && typeof v === 'string' && v) {
      const resolvedWeapon = resolveLegacyWeapon(k);
      if (!resolvedWeapon || !getArmoryWeapon(resolvedWeapon.id)) continue;
      const evoId = normalizeLegacyEvolutionId(v);
      const evoDef = getWeaponEvolution(evoId);
      if (evoDef && evoDef.weaponId === resolvedWeapon.id) {
        out[resolvedWeapon.id] = evoId;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
};

const sanitizePresetCharms = (raw: readonly string[]): string[] => {
  const out: string[] = [];
  for (const id of raw) {
    if (!id) continue;
    const resolved = getArmoryWeapon(id) ? id : resolveLegacyWeapon(id)?.id;
    if (resolved && getArmoryWeapon(resolved) && !out.includes(resolved)) out.push(resolved);
  }
  return out;
};

const isPresetLike = (v: unknown): v is LoadoutPreset => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (o.slot === 0 || o.slot === 1 || o.slot === 2) &&
    typeof o.name === 'string' && typeof o.fighter === 'string' &&
    Array.isArray(o.charms) && o.charms.every(c => typeof c === 'string');
};

export const loadLoadoutPresets = (): (LoadoutPreset | null)[] => {
  try {
    const raw = storage.getString(PRESETS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(parsed)) return emptyPresetSlots();
    return Array.from({ length: PRESET_SLOT_COUNT }, (_, i) => {
      const item = parsed[i];
      if (!isPresetLike(item)) return null;
      const equippedEvolutions = sanitizeEquippedEvos(item.equippedEvolutions);
      return {
        slot: i as 0 | 1 | 2, name: item.name, fighter: migrateCharacterName(item.fighter),
        charms: sanitizePresetCharms(item.charms),
        savedAt: typeof item.savedAt === 'number' && Number.isFinite(item.savedAt) ? item.savedAt : 0,
        ...(equippedEvolutions ? { equippedEvolutions } : {}),
      };
    });
  } catch {
    return emptyPresetSlots();
  }
};

const writePresets = (presets: (LoadoutPreset | null)[]): void => {
  try { storage.set(PRESETS_STORAGE_KEY, JSON.stringify(presets)); } catch {}
};

export const saveLoadoutPreset = (slot: 0 | 1 | 2, save: AdventureSave, name?: string): (LoadoutPreset | null)[] => {
  const next = loadLoadoutPresets();
  if (!isValidPresetSlot(slot)) return next;
  const resolvedName = (name ?? next[slot]?.name ?? DEFAULT_PRESET_NAMES[slot]).trim() || DEFAULT_PRESET_NAMES[slot];
  const charms = [...fightCharms(save)];
  const equippedEvolutions: Record<string, string> = {};
  for (const wId of charms) {
    const evoId = save.equippedEvolutions?.[wId];
    if (typeof evoId === 'string' && evoId) equippedEvolutions[wId] = evoId;
  }
  next[slot] = {
    slot, name: resolvedName, fighter: save.selectedFighter, charms,
    ...(Object.keys(equippedEvolutions).length > 0 ? { equippedEvolutions } : {}),
    savedAt: Date.now(),
  };
  writePresets(next);
  return next;
};

export const clearLoadoutPreset = (slot: 0 | 1 | 2): (LoadoutPreset | null)[] => {
  const next = loadLoadoutPresets();
  if (!isValidPresetSlot(slot)) return next;
  next[slot] = null;
  writePresets(next);
  return next;
};

export const applyLoadoutPreset = (save: AdventureSave, preset: LoadoutPreset): AdventureSave => {
  const presetFighter = migrateCharacterName(preset.fighter, save.selectedFighter);
  const fighter = save.unlockedFighters.includes(presetFighter) ? presetFighter : save.selectedFighter;
  const maxCharms = charmSlotsOf(save);
  const ownedSet = new Set(save.armory);
  const charms: string[] = [];
  for (const rawId of preset.charms) {
    const resolved = typeof rawId === 'string' && rawId ? resolveLegacyWeapon(rawId) : null;
    if (resolved && ownedSet.has(resolved.id) && !charms.includes(resolved.id) && charms.length < maxCharms) {
      charms.push(resolved.id);
    }
  }
  const unlockedEvos = new Set<string>(save.unlockedWeaponEvolutions ?? []);
  const equippedEvolutions: Record<string, string> = { ...(save.equippedEvolutions ?? {}) };
  for (const [rawWeaponId, rawEvoId] of Object.entries(preset.equippedEvolutions ?? {})) {
    if (typeof rawEvoId !== 'string' || !rawEvoId) continue;
    const weaponId = resolveLegacyWeapon(rawWeaponId)?.id;
    const evoId = normalizeLegacyEvolutionId(rawEvoId);
    if (weaponId && ownedSet.has(weaponId) && unlockedEvos.has(evoId) && evoId.startsWith(`${weaponId}:`)) {
      equippedEvolutions[weaponId] = evoId;
    }
  }
  return { ...save, selectedFighter: fighter, charms, equippedEvolutions };
};

export const reorderCharmSlots = (save: AdventureSave, fromIndex: number, toIndex: number): AdventureSave => {
  const charms = [...fightCharms(save)];
  if (
    !Number.isInteger(fromIndex) || !Number.isInteger(toIndex) ||
    fromIndex < 0 || toIndex < 0 || fromIndex >= charms.length || toIndex >= charms.length || fromIndex === toIndex
  ) return save;
  const [moved] = charms.splice(fromIndex, 1);
  charms.splice(toIndex, 0, moved);
  return { ...save, charms };
};
