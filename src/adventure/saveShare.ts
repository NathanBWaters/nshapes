/**
 * Portable checksummed Save Backup Codes (`TRIOEVO1:<CHECKSUM>:<BASE64URL>`)
 * covering Adventure, Starfall Summit, Spotlight, Wardrobe, Loadout Presets,
 * Battle History, and Keybindings — plus pre-import backup restore helpers.
 */
import type { AdventureSave } from './types';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { fnv1a32 } from '@/utils/prng';
import { storage } from '@/utils/storage';
import { migrateCharacterName } from '@/utils/fighterMigration';
import {
  backupAdventureSaveBeforeOverwrite,
  hasAdventurePreImportBackup,
  hydrateAdventureSave,
  loadAdventureSave,
  loadBattleHistory,
  restoreAdventurePreImportBackup,
  restoreBattleHistory,
  writeAdventureSave,
} from './save';
import { HISTORY_LIMIT, sanitizeBattleRecord, trimReplays, type BattleRecord } from './history';
import { loadLoadoutPresets, PRESET_SLOT_COUNT, type LoadoutPreset } from './loadoutPresets';
import { getArmoryWeapon, resolveLegacyWeapon } from './data/armory';
import { normalizeLegacyEvolutionId } from './data/evolutions';
import { getWeaponEvolution } from './data/weaponEvolutions';
import type { SpireMeta, SpireRun } from '@/spire/types';
import {
  backupSpireStorageBeforeOverwrite,
  hydrateSpireMeta,
  hydrateSpireRun,
  loadSpireMeta,
  loadSpireRun,
  writeSpireMeta,
  writeSpireRun,
} from '@/spire/save';
import { SpotlightStorage, sanitizeSpotlightState } from '@/spotlight/storage';
import type { SpotlightPersistedState } from '@/spotlight/types';
import { isValidWardrobeAssetKey, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { RIG_CHARACTER_IDS, type CharacterWardrobeMap, type RigCharacterId, type WardrobeLoadout } from '@/rig/types';
import {
  WARDROBE_STORAGE_KEY,
  createDefaultWardrobeMap,
  loadUnlockedWardrobeAssets,
  loadUnseenWardrobeAssets,
  loadWardrobeMap,
  normalizeLoadout,
  saveWardrobeState,
} from '@/rig/wardrobeStore';
import { KEYBINDINGS_STORAGE_PREFIX, KeybindingsStorage, type KeybindingsMap } from '@/utils/keybindings';

export const SAVE_BACKUP_PREFIX = 'TRIOEVO1';
const LEGACY_SAVE_BACKUP_PREFIX = 'NSHAPES1';

const SPIRE_META_PRE_IMPORT_KEY = 'spire_v1_meta_pre_import';
const SPIRE_RUN_PRE_IMPORT_KEY = 'spire_v1_run_pre_import';
const PRESETS_STORAGE_KEY = 'adventure_v2_loadout_presets';
const PRESETS_PRE_IMPORT_KEY = 'adventure_v2_loadout_presets_pre_import';
const WARDROBE_PRE_IMPORT_KEY = `${WARDROBE_STORAGE_KEY}_pre_import`;
const KEYBINDINGS_PRE_IMPORT_KEY = `${KEYBINDINGS_STORAGE_PREFIX}_pre_import`;

export const computeBackupChecksum = (payload: string): string =>
  fnv1a32(payload).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);

export interface WardrobeBackupSlice {
  loadouts: Partial<Record<RigCharacterId, WardrobeLoadout>>;
  unlockedAssets?: WardrobeAssetKey[];
  unseenUnlockedAssets?: WardrobeAssetKey[];
}

export interface FullSaveBackupExtras {
  wardrobe?: WardrobeBackupSlice;
  loadoutPresets?: (LoadoutPreset | null)[];
  battleHistory?: BattleRecord[];
  keybindings?: KeybindingsMap;
}

export interface FullSaveBackupPayload extends FullSaveBackupExtras {
  v: 1;
  adventure: AdventureSave;
  spireMeta: SpireMeta;
  spireRun: SpireRun | null;
  spotlight?: SpotlightPersistedState;
}

export type DecodeFullSaveResult =
  | ({
      ok: true;
      adventure: AdventureSave;
      spireMeta: SpireMeta;
      spireRun: SpireRun | null;
      spotlight?: SpotlightPersistedState;
    } & FullSaveBackupExtras)
  | { ok: false; error: string };

const fail = (error: string): DecodeFullSaveResult => ({ ok: false, error });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const sanitizeWardrobeSlice = (raw: unknown): WardrobeBackupSlice | undefined => {
  if (!isRecord(raw)) return undefined;
  const rawLoadouts = isRecord(raw.loadouts) ? raw.loadouts : {};
  const loadouts: Partial<Record<RigCharacterId, WardrobeLoadout>> = {};
  for (const id of RIG_CHARACTER_IDS) {
    if (isRecord(rawLoadouts[id])) {
      loadouts[id] = normalizeLoadout(rawLoadouts[id]);
    }
  }
  const unlockedAssets = Array.isArray(raw.unlockedAssets)
    ? [...new Set(raw.unlockedAssets.filter((k): k is WardrobeAssetKey => typeof k === 'string' && isValidWardrobeAssetKey(k)))]
    : undefined;
  const unseenUnlockedAssets = Array.isArray(raw.unseenUnlockedAssets)
    ? [...new Set(raw.unseenUnlockedAssets.filter((k): k is WardrobeAssetKey => typeof k === 'string' && isValidWardrobeAssetKey(k)))]
    : undefined;
  return {
    loadouts,
    ...(unlockedAssets ? { unlockedAssets } : {}),
    ...(unseenUnlockedAssets ? { unseenUnlockedAssets } : {}),
  };
};

const sanitizePresetsSlice = (raw: unknown): (LoadoutPreset | null)[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  return Array.from({ length: PRESET_SLOT_COUNT }, (_, i) => {
    const item = raw[i];
    if (!isRecord(item)) return null;
    if (typeof item.name !== 'string' || typeof item.fighter !== 'string' || !Array.isArray(item.charms)) return null;
    const charms: string[] = [];
    for (const c of item.charms) {
      if (typeof c !== 'string' || !c) continue;
      const resolved = getArmoryWeapon(c) ? c : resolveLegacyWeapon(c)?.id;
      if (resolved && getArmoryWeapon(resolved) && !charms.includes(resolved)) charms.push(resolved);
    }
    const equippedEvolutions: Record<string, string> = {};
    if (isRecord(item.equippedEvolutions)) {
      for (const [k, v] of Object.entries(item.equippedEvolutions)) {
        if (typeof v !== 'string' || !v) continue;
        const resolvedW = getArmoryWeapon(k) ? k : resolveLegacyWeapon(k)?.id;
        if (!resolvedW || !getArmoryWeapon(resolvedW)) continue;
        const evoId = normalizeLegacyEvolutionId(v);
        const evoDef = getWeaponEvolution(evoId);
        if (evoDef && evoDef.weaponId === resolvedW) equippedEvolutions[resolvedW] = evoId;
      }
    }
    return {
      slot: i as 0 | 1 | 2,
      name: item.name,
      fighter: migrateCharacterName(item.fighter),
      charms,
      savedAt: typeof item.savedAt === 'number' && Number.isFinite(item.savedAt) ? item.savedAt : 0,
      ...(Object.keys(equippedEvolutions).length > 0 ? { equippedEvolutions } : {}),
    };
  });
};

const sanitizeHistorySlice = (raw: unknown): BattleRecord[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  return trimReplays(
    raw
      .map(sanitizeBattleRecord)
      .filter((b): b is BattleRecord => b !== null)
      .slice(-HISTORY_LIMIT),
    0
  );
};

const sanitizeKeybindingsSlice = (raw: unknown): KeybindingsMap | undefined => {
  if (!isRecord(raw)) return undefined;
  return raw as KeybindingsMap;
};

const readCurrentWardrobeSlice = (): WardrobeBackupSlice => {
  const map = loadWardrobeMap();
  const loadouts: Partial<Record<RigCharacterId, WardrobeLoadout>> = {};
  for (const id of RIG_CHARACTER_IDS) {
    loadouts[id] = map[id];
  }
  return {
    loadouts,
    unlockedAssets: [...loadUnlockedWardrobeAssets()],
    unseenUnlockedAssets: [...loadUnseenWardrobeAssets()],
  };
};

const applyWardrobeSlice = (slice: WardrobeBackupSlice): void => {
  const map: CharacterWardrobeMap = createDefaultWardrobeMap();
  for (const id of RIG_CHARACTER_IDS) {
    if (slice.loadouts[id]) map[id] = normalizeLoadout(slice.loadouts[id]);
  }
  saveWardrobeState(map, slice.unlockedAssets, slice.unseenUnlockedAssets);
};

const applyPresetsSlice = (presets: (LoadoutPreset | null)[]): void => {
  try {
    storage.set(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch (e) {
    console.warn('Could not write restored loadout presets.', e);
  }
};

const backupExtraStoresBeforeOverwrite = (): void => {
  const snapshotKey = (fromKey: string, toKey: string) => {
    try {
      const raw = storage.getString(fromKey);
      if (raw) storage.set(toKey, raw);
    } catch (e) {
      console.warn(`Could not back up ${fromKey} before import.`, e);
    }
  };
  snapshotKey(WARDROBE_STORAGE_KEY, WARDROBE_PRE_IMPORT_KEY);
  snapshotKey(PRESETS_STORAGE_KEY, PRESETS_PRE_IMPORT_KEY);
  snapshotKey(KEYBINDINGS_STORAGE_PREFIX, KEYBINDINGS_PRE_IMPORT_KEY);
};

export const encodeFullSaveBackup = (
  adventure: AdventureSave,
  spireMeta: SpireMeta,
  spireRun: SpireRun | null = null,
  spotlight?: SpotlightPersistedState,
  extras?: FullSaveBackupExtras
): string => {
  const cleanHistory = extras?.battleHistory ? sanitizeHistorySlice(extras.battleHistory) : undefined;
  const payload: FullSaveBackupPayload = {
    v: 1,
    adventure,
    spireMeta,
    spireRun,
    ...(spotlight ? { spotlight: sanitizeSpotlightState(spotlight) } : {}),
    ...(extras?.wardrobe ? { wardrobe: extras.wardrobe } : {}),
    ...(extras?.loadoutPresets ? { loadoutPresets: extras.loadoutPresets } : {}),
    ...(cleanHistory && cleanHistory.length > 0 ? { battleHistory: cleanHistory } : {}),
    ...(extras?.keybindings ? { keybindings: extras.keybindings } : {}),
  };
  const b64 = encodeBase64Url(JSON.stringify(payload));
  return `${SAVE_BACKUP_PREFIX}:${computeBackupChecksum(b64)}:${b64}`;
};

export const decodeFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  if (!rawCode || typeof rawCode !== 'string') return fail('Please paste your backup code first.');
  const parts = rawCode.trim().replace(/\s+/g, '').split(':');
  if (parts.length !== 3 || (parts[0] !== SAVE_BACKUP_PREFIX && parts[0] !== LEGACY_SAVE_BACKUP_PREFIX)) {
    return fail("That doesn't look like a TrioEvo backup code — make sure you copied the whole code.");
  }
  const [, checksum, b64] = parts;
  if (!b64) return fail('That backup code looks incomplete — try copying the whole code again.');
  if (checksum.toUpperCase() !== computeBackupChecksum(b64)) {
    return fail('That backup code looks incomplete or mistyped — try copying the whole code again.');
  }
  const json = decodeBase64Url(b64);
  if (!json) return fail('That backup code looks incomplete — try copying the whole code again.');
  try {
    const parsed = JSON.parse(json) as Partial<FullSaveBackupPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
      return fail('That backup code is from a different game version and cannot be restored here.');
    }
    const adventure = hydrateAdventureSave(parsed.adventure);
    if (!adventure) return fail("We couldn't read the Adventure progress in that backup code.");
    const spireMeta = hydrateSpireMeta(parsed.spireMeta);
    if (!spireMeta) return fail("We couldn't read the Starfall Summit progress in that backup code.");
    let spireRun: SpireRun | null = null;
    if (parsed.spireRun !== null && parsed.spireRun !== undefined) {
      spireRun = hydrateSpireRun(parsed.spireRun);
      if (!spireRun) return fail("We couldn't read the saved climb in that backup code.");
    }
    const spotlight =
      parsed.spotlight && typeof parsed.spotlight === 'object' && !Array.isArray(parsed.spotlight)
        ? sanitizeSpotlightState(parsed.spotlight)
        : undefined;
    const wardrobe = sanitizeWardrobeSlice(parsed.wardrobe);
    const loadoutPresets = sanitizePresetsSlice(parsed.loadoutPresets);
    const battleHistory = sanitizeHistorySlice(parsed.battleHistory);
    const keybindings = sanitizeKeybindingsSlice(parsed.keybindings);
    return {
      ok: true,
      adventure,
      spireMeta,
      spireRun,
      ...(spotlight ? { spotlight } : {}),
      ...(wardrobe ? { wardrobe } : {}),
      ...(loadoutPresets ? { loadoutPresets } : {}),
      ...(battleHistory ? { battleHistory } : {}),
      ...(keybindings ? { keybindings } : {}),
    };
  } catch {
    return fail("That backup code couldn't be read — try copying the whole code again.");
  }
};

export const exportFullSaveBackup = (): string => {
  const battleHistory = trimReplays(loadBattleHistory(), 0);
  const loadoutPresets = loadLoadoutPresets();
  const hasAnyPreset = loadoutPresets.some(Boolean);
  return encodeFullSaveBackup(loadAdventureSave(), loadSpireMeta(), loadSpireRun(), SpotlightStorage.get(), {
    wardrobe: readCurrentWardrobeSlice(),
    ...(hasAnyPreset ? { loadoutPresets } : {}),
    ...(battleHistory.length > 0 ? { battleHistory } : {}),
    keybindings: KeybindingsStorage.get(),
  });
};

export const importFullSaveBackup = (rawCode: string): DecodeFullSaveResult => {
  const decoded = decodeFullSaveBackup(rawCode);
  if (!decoded.ok) return decoded;
  backupAdventureSaveBeforeOverwrite();
  backupSpireStorageBeforeOverwrite();
  backupExtraStoresBeforeOverwrite();
  writeAdventureSave(decoded.adventure);
  writeSpireMeta(decoded.spireMeta);
  writeSpireRun(decoded.spireRun);
  if (decoded.spotlight) SpotlightStorage.restore(decoded.spotlight);
  if (decoded.wardrobe) applyWardrobeSlice(decoded.wardrobe);
  if (decoded.loadoutPresets) applyPresetsSlice(decoded.loadoutPresets);
  if (decoded.battleHistory) restoreBattleHistory(decoded.battleHistory);
  if (decoded.keybindings) KeybindingsStorage.set(decoded.keybindings);
  return decoded;
};

/** True when a pre-import snapshot exists so the player can undo an accidental backup restore. */
export const hasPreImportSaveBackup = (): boolean => {
  if (hasAdventurePreImportBackup()) return true;
  try {
    const rawMeta = storage.getString(SPIRE_META_PRE_IMPORT_KEY);
    return typeof rawMeta === 'string' && rawMeta.length > 0;
  } catch {
    return false;
  }
};

/**
 * Restore the snapshot saved immediately before the last `importFullSaveBackup` call
 * (Adventure, Battle History, Starfall Summit Meta/Run, Wardrobe, Loadout Presets & Keybindings).
 */
export const restorePreImportSaveBackup = (): { ok: boolean; error?: string } => {
  if (!hasPreImportSaveBackup()) {
    return { ok: false, error: 'No pre-import backup is available to restore.' };
  }
  let restoredAny = false;
  const adv = restoreAdventurePreImportBackup();
  if (adv) restoredAny = true;

  try {
    const rawMeta = storage.getString(SPIRE_META_PRE_IMPORT_KEY);
    if (rawMeta) {
      const hydratedMeta = hydrateSpireMeta(JSON.parse(rawMeta));
      if (hydratedMeta) {
        writeSpireMeta(hydratedMeta);
        restoredAny = true;
      }
    }
  } catch (e) {
    console.warn('Could not restore pre-import Summit meta backup.', e);
  }

  try {
    const rawRun = storage.getString(SPIRE_RUN_PRE_IMPORT_KEY);
    if (rawRun) {
      const hydratedRun = hydrateSpireRun(JSON.parse(rawRun));
      if (hydratedRun) writeSpireRun(hydratedRun);
    }
  } catch (e) {
    console.warn('Could not restore pre-import Summit run backup.', e);
  }

  try {
    const rawWardrobe = storage.getString(WARDROBE_PRE_IMPORT_KEY);
    if (rawWardrobe) {
      const parsedWardrobe = sanitizeWardrobeSlice(JSON.parse(rawWardrobe));
      if (parsedWardrobe) applyWardrobeSlice(parsedWardrobe);
    }
  } catch (e) {
    console.warn('Could not restore pre-import Wardrobe backup.', e);
  }

  try {
    const rawPresets = storage.getString(PRESETS_PRE_IMPORT_KEY);
    if (rawPresets) {
      const parsedPresets = sanitizePresetsSlice(JSON.parse(rawPresets));
      if (parsedPresets) applyPresetsSlice(parsedPresets);
    }
  } catch (e) {
    console.warn('Could not restore pre-import loadout presets backup.', e);
  }

  try {
    const rawKeys = storage.getString(KEYBINDINGS_PRE_IMPORT_KEY);
    if (rawKeys) {
      const parsedKeys = sanitizeKeybindingsSlice(JSON.parse(rawKeys));
      if (parsedKeys) KeybindingsStorage.set(parsedKeys);
    }
  } catch (e) {
    console.warn('Could not restore pre-import keybindings backup.', e);
  }

  return restoredAny
    ? { ok: true }
    : { ok: false, error: 'Could not read the saved pre-import backup.' };
};
