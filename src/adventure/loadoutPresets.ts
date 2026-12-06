/**
 * Armory Loadout Presets & Reordering:
 *  - 3 persistent named Loadout Presets (Burst / Survival / Farm) stored in MMKV
 *    independently of `save.ts`, with backwards-compatible per-weapon
 *    `equippedEvolutions` snapshot/restore.
 *  - Pure `reorderCharmSlots` helper for belt slot left/right reordering (`Understudy`).
 *  - Re-exports `autoBuildLoadout` and `filterAndSortArmory` from `loadout.ts`.
 */
import type { CharacterName } from '@/types';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';
import { resolveLegacyWeapon } from './data/armory';
import { normalizeLegacyEvolutionId } from './data/evolutions';
import {
  autoBuildLoadout,
  charmSlotsOf,
  fightCharms,
  filterAndSortArmory,
  filterAndSortArmoryDetailed,
  isSynergyGroupActive,
  matchArmoryWeaponSynergies,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
  type ArmoryFilterMatch,
  type ArmoryFilterOptions,
  type ArmoryQuickFilter,
  type ArmorySortMode,
  type AutoBuildResult,
  type SynergyFilterToken,
  type SynergyMatchMode,
} from './loadout';
import type { AdventureSave } from './types';

export {
  autoBuildLoadout,
  filterAndSortArmory,
  filterAndSortArmoryDetailed,
  isSynergyGroupActive,
  matchArmoryWeaponSynergies,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
  type ArmoryFilterMatch,
  type ArmoryFilterOptions,
  type ArmoryQuickFilter,
  type ArmorySortMode,
  type AutoBuildResult,
  type SynergyFilterToken,
  type SynergyMatchMode,
};

export const PRESET_SLOT_COUNT = 3;
export const DEFAULT_PRESET_NAMES = ['Burst', 'Survival', 'Farm'] as const;
const PRESETS_STORAGE_KEY = 'adventure_v2_loadout_presets';

export interface LoadoutPreset {
  slot: 0 | 1 | 2;
  name: string;
  fighter: CharacterName;
  charms: string[];
  /** Optional snapshot of equipped per-weapon evolutions for the preset's charms */
  equippedEvolutions?: Record<string, string>;
  savedAt: number;
}

const emptyPresetSlots = (): (LoadoutPreset | null)[] => [null, null, null];

const isValidPresetSlot = (slot: number): slot is 0 | 1 | 2 =>
  Number.isInteger(slot) && slot >= 0 && slot < PRESET_SLOT_COUNT;

const sanitizeEquippedEvos = (raw: unknown): Record<string, string> | undefined => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k.length > 0 && typeof v === 'string' && v.length > 0) {
      const resolvedWeapon = resolveLegacyWeapon(k);
      if (!resolvedWeapon) continue;
      out[resolvedWeapon.id] = normalizeLegacyEvolutionId(v);
      count++;
    }
  }
  return count > 0 ? out : undefined;
};

const isPresetLike = (v: unknown): v is LoadoutPreset => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return (
    (o.slot === 0 || o.slot === 1 || o.slot === 2) &&
    typeof o.name === 'string' &&
    typeof o.fighter === 'string' &&
    Array.isArray(o.charms) &&
    o.charms.every(c => typeof c === 'string')
  );
};

export const loadLoadoutPresets = (): (LoadoutPreset | null)[] => {
  try {
    const raw = storage.getString(PRESETS_STORAGE_KEY);
    if (!raw) return emptyPresetSlots();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return emptyPresetSlots();
    const out = emptyPresetSlots();
    for (let i = 0; i < PRESET_SLOT_COUNT; i++) {
      const item = parsed[i];
      if (isPresetLike(item)) {
        const equippedEvolutions = sanitizeEquippedEvos(item.equippedEvolutions);
        out[i] = {
          slot: i as 0 | 1 | 2,
          name: item.name,
          fighter: migrateCharacterName(item.fighter),
          charms: [...item.charms],
          savedAt: typeof item.savedAt === 'number' && Number.isFinite(item.savedAt) ? item.savedAt : 0,
          ...(equippedEvolutions ? { equippedEvolutions } : {}),
        };
      }
    }
    return out;
  } catch {
    return emptyPresetSlots();
  }
};

const writePresets = (presets: (LoadoutPreset | null)[]): void => {
  try {
    storage.set(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore storage write errors in restricted / test environments
  }
};

export const saveLoadoutPreset = (
  slot: 0 | 1 | 2,
  save: AdventureSave,
  name?: string
): (LoadoutPreset | null)[] => {
  const next = loadLoadoutPresets();
  if (!isValidPresetSlot(slot)) return next;
  const resolvedName = (name ?? next[slot]?.name ?? DEFAULT_PRESET_NAMES[slot]).trim() || DEFAULT_PRESET_NAMES[slot];
  const charms = [...fightCharms(save)];
  const equippedEvolutions: Record<string, string> = {};
  for (const wId of charms) {
    const evoId = save.equippedEvolutions?.[wId];
    if (typeof evoId === 'string' && evoId.length > 0) {
      equippedEvolutions[wId] = evoId;
    }
  }
  next[slot] = {
    slot,
    name: resolvedName,
    fighter: save.selectedFighter,
    charms,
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

/** Apply a saved preset safely against the player's currently unlocked inventory, evolutions, and slot limits. */
export const applyLoadoutPreset = (save: AdventureSave, preset: LoadoutPreset): AdventureSave => {
  const presetFighter = migrateCharacterName(preset.fighter, save.selectedFighter);
  const fighter = save.unlockedFighters.includes(presetFighter)
    ? presetFighter
    : save.selectedFighter;
  const maxCharms = charmSlotsOf(save);
  const ownedSet = new Set(save.armory);
  const charms: string[] = [];
  for (const rawId of preset.charms) {
    if (typeof rawId !== 'string' || !rawId) continue;
    const resolved = resolveLegacyWeapon(rawId);
    if (resolved && ownedSet.has(resolved.id) && !charms.includes(resolved.id) && charms.length < maxCharms) {
      charms.push(resolved.id);
    }
  }
  // Merge valid unlocked per-weapon evolutions from preset without clobbering unrelated weapons
  const unlockedEvos = new Set<string>(save.unlockedWeaponEvolutions ?? []);
  const equippedEvolutions: Record<string, string> = { ...(save.equippedEvolutions ?? {}) };
  if (preset.equippedEvolutions) {
    for (const [rawWeaponId, rawEvoId] of Object.entries(preset.equippedEvolutions)) {
      if (typeof rawEvoId !== 'string' || !rawEvoId) continue;
      const resolvedWeapon = resolveLegacyWeapon(rawWeaponId);
      const weaponId = resolvedWeapon?.id;
      const evoId = normalizeLegacyEvolutionId(rawEvoId);
      if (weaponId && ownedSet.has(weaponId) && unlockedEvos.has(evoId) && evoId.startsWith(`${weaponId}:`)) {
        equippedEvolutions[weaponId] = evoId;
      }
    }
  }
  return {
    ...save,
    selectedFighter: fighter,
    charms,
    equippedEvolutions,
  };
};

/** Move an equipped charm from `fromIndex` to `toIndex`, preserving belt order (key for `Understudy`). */
export const reorderCharmSlots = (
  save: AdventureSave,
  fromIndex: number,
  toIndex: number
): AdventureSave => {
  const charms = [...fightCharms(save)];
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= charms.length ||
    toIndex >= charms.length ||
    fromIndex === toIndex
  ) {
    return save;
  }
  const [moved] = charms.splice(fromIndex, 1);
  charms.splice(toIndex, 0, moved);
  return { ...save, charms };
};
