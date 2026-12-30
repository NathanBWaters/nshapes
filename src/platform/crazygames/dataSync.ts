/**
 * CrazyGames `SDK.data` cloud save hydration & debounced mirroring.
 *
 * Syncs ONLY canonical TrioEvo save keys (`STORES` from `src/lab/backup.ts` plus
 * core user preferences), strictly excluding analytics queues/history/heavy logs,
 * enforcing a safe < 900 KB footprint under CrazyGames' 1 MB `dataLimitExcedeed` cap,
 * and handling `dataModuleDisabled` & `dataLimitExcedeed` cleanly.
 */
import type { StorageLike } from '@/utils/storageHelpers';
import type { CrazyGamesDataModule } from './types';

/** Safe total cloud JSON ceiling (< 1,048,576 byte CrazyGames `SDK.data` cap). */
export const MAX_CRAZYGAMES_DATA_BYTES = 900_000;

/** Debounce interval before flushing queued key writes to `SDK.data`. */
export const CRAZYGAMES_DATA_SYNC_DEBOUNCE_MS = 600;

/**
 * Canonical keys mirrored to `SDK.data`.
 * Matches `STORES` in `src/lab/backup.ts` plus compact user preferences.
 * Deliberately excludes `analytics_*`, `trioevo_item_feedback_*`, `trioevo_peak_coop_run_*`,
 * and ephemeral restore snapshots.
 */
export const CANONICAL_CLOUD_SAVE_KEYS: ReadonlySet<string> = new Set([
  // Backup STORES (`src/lab/backup.ts`)
  'summit_progress',
  'lab_run',
  'lab_souvenirs',
  'trioevo_wardrobe_v1',
  'trioevo_keybindings_v1',
  // Core user preferences
  'sound_enabled',
  'music_enabled',
  'colorblind_mode',
  'spotlight_guides_v1',
  'trioevo_audio_config_v1',
  'text_size_mode',
  'haptics_enabled',
  'screen_shake_enabled',
  'screen_flash_enabled',
  'fight_effects_enabled',
  'dopamine_max_enabled',
]);

const BOOLEAN_CLOUD_KEYS: ReadonlySet<string> = new Set([
  'sound_enabled',
  'music_enabled',
  'colorblind_mode',
  'haptics_enabled',
  'screen_shake_enabled',
  'screen_flash_enabled',
  'fight_effects_enabled',
  'dopamine_max_enabled',
]);

let activeDataModule: CrazyGamesDataModule | null = null;
let dataModuleDisabled = false;
let hydrating = false;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const pendingOps = new Map<string, string | null>();
const mirroredBytes = new Map<string, number>();

const extractErrorCode = (err: unknown): string => {
  if (!err || typeof err !== 'object') return '';
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
};

const utf8ByteLength = (text: string): number => {
  if (typeof TextEncoder !== 'undefined') {
    try {
      return new TextEncoder().encode(text).length;
    } catch {
      /* fallback below */
    }
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
};

const entryOverheadBytes = (key: string, value: string): number =>
  utf8ByteLength(key) + utf8ByteLength(value) + 8;

const totalMirroredBytes = (): number => {
  let sum = 2; // `{}` JSON wrapper
  for (const size of mirroredBytes.values()) sum += size;
  return sum;
};

export const isCanonicalCloudSaveKey = (key: string): boolean =>
  CANONICAL_CLOUD_SAVE_KEYS.has(key);

export const isCrazyGamesDataSyncActive = (): boolean =>
  activeDataModule !== null && !dataModuleDisabled;

export const isCrazyGamesDataModuleDisabled = (): boolean => dataModuleDisabled;

export interface HydrateCloudSaveOptions {
  onBoolPrefHydrated?: (key: string, value: boolean) => void;
  onHydrated?: (hydratedKeys: string[]) => void;
}

export interface HydrateCloudSaveResult {
  hydratedKeys: string[];
  disabled: boolean;
}

/**
 * Activate `SDK.data` mirroring and hydrate canonical save keys into local storage.
 * Must be called on CrazyGames boot BEFORE flipping `clientReady = true`.
 */
export function activateCrazyGamesDataSync(
  dataModule: CrazyGamesDataModule,
  store: StorageLike,
  opts?: HydrateCloudSaveOptions,
): HydrateCloudSaveResult {
  activeDataModule = dataModule;
  dataModuleDisabled = false;
  mirroredBytes.clear();
  pendingOps.clear();
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  const hydratedKeys: string[] = [];
  hydrating = true;
  try {
    for (const key of CANONICAL_CLOUD_SAVE_KEYS) {
      let cloudVal: string | null = null;
      try {
        cloudVal = dataModule.getItem(key);
      } catch (err) {
        const code = extractErrorCode(err);
        if (code === 'dataModuleDisabled') {
          dataModuleDisabled = true;
          activeDataModule = null;
          break;
        }
        continue;
      }

      if (typeof cloudVal === 'string' && cloudVal.length > 0) {
        mirroredBytes.set(key, entryOverheadBytes(key, cloudVal));
        try {
          if (BOOLEAN_CLOUD_KEYS.has(key)) {
            const parsedBool = cloudVal === 'true' || cloudVal === '1';
            store.set?.(key, parsedBool);
            opts?.onBoolPrefHydrated?.(key, parsedBool);
          } else {
            store.set?.(key, cloudVal);
          }
          hydratedKeys.push(key);
        } catch {
          /* local fallback store error should never block boot */
        }
      }
    }
    if (hydratedKeys.length > 0) {
      opts?.onHydrated?.(hydratedKeys);
    }
  } finally {
    hydrating = false;
  }

  return { hydratedKeys, disabled: dataModuleDisabled };
}

const scheduleFlush = (): void => {
  if (debounceTimer !== null) return;
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    flushCrazyGamesDataSync();
  }, CRAZYGAMES_DATA_SYNC_DEBOUNCE_MS);
  (debounceTimer as unknown as { unref?: () => void })?.unref?.();
};

/** Queue a canonical key write to be mirrored (debounced) to `SDK.data`. */
export function notifyCrazyGamesStorageWrite(key: string, value: string | number | boolean): void {
  if (!activeDataModule || dataModuleDisabled || hydrating) return;
  if (!CANONICAL_CLOUD_SAVE_KEYS.has(key)) return;
  const serialized = typeof value === 'boolean' ? (value ? 'true' : 'false') : String(value);
  pendingOps.set(key, serialized);
  scheduleFlush();
}

/** Queue a canonical key deletion to be mirrored (debounced) to `SDK.data`. */
export function notifyCrazyGamesStorageRemove(key: string): void {
  if (!activeDataModule || dataModuleDisabled || hydrating) return;
  if (!CANONICAL_CLOUD_SAVE_KEYS.has(key)) return;
  pendingOps.set(key, null);
  scheduleFlush();
}

/** Immediately flush pending canonical cloud save writes/removals to `SDK.data`. */
export function flushCrazyGamesDataSync(): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  const mod = activeDataModule;
  if (!mod || dataModuleDisabled || pendingOps.size === 0) {
    pendingOps.clear();
    return;
  }

  const batch = Array.from(pendingOps.entries());
  pendingOps.clear();

  for (const [key, val] of batch) {
    if (dataModuleDisabled) break;
    if (val === null) {
      try {
        mod.removeItem(key);
        mirroredBytes.delete(key);
      } catch (err) {
        if (extractErrorCode(err) === 'dataModuleDisabled') {
          dataModuleDisabled = true;
          activeDataModule = null;
          break;
        }
      }
      continue;
    }

    const nextEntrySize = entryOverheadBytes(key, val);
    const prevEntrySize = mirroredBytes.get(key) ?? 0;
    const projectedTotal = totalMirroredBytes() - prevEntrySize + nextEntrySize;
    if (projectedTotal > MAX_CRAZYGAMES_DATA_BYTES) {
      // Respect the safe < 900 KB cap rather than tripping CrazyGames' 1 MB `dataLimitExcedeed` wall.
      continue;
    }

    try {
      mod.setItem(key, val);
      mirroredBytes.set(key, nextEntrySize);
    } catch (err) {
      const code = extractErrorCode(err);
      if (code === 'dataModuleDisabled') {
        dataModuleDisabled = true;
        activeDataModule = null;
        break;
      }
      if (code === 'dataLimitExcedeed' || code === 'dataLimitExceeded') {
        // Leave existing cloud entries intact and skip this oversized write cleanly.
        continue;
      }
    }
  }
}

/** Reset internal cloud sync state (used by Jest unit tests). */
export function resetCrazyGamesDataSync(): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  pendingOps.clear();
  mirroredBytes.clear();
  activeDataModule = null;
  dataModuleDisabled = false;
  hydrating = false;
}
