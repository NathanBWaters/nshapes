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

const isPlainObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const LAB_PHASE_RANK: Readonly<Record<string, number>> = {
  setup: 0,
  fight: 1,
  defeat: 2,
  shop: 3,
  victory: 4,
};

interface ParsedLabRunScore {
  runId: string;
  rev: number;
  savedAt: number;
  floor: number;
  phaseRank: number;
  matches: number;
  foeHp: number;
}

const parseLabRunScore = (raw: string | undefined): ParsedLabRunScore | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!isPlainObj(parsed) || parsed.v !== 1 || !isPlainObj(parsed.run)) return null;
    const run = parsed.run;
    if (typeof run.runId !== 'string' || !run.runId) return null;
    const fight = isPlainObj(parsed.fight) ? parsed.fight : null;
    return {
      runId: run.runId,
      rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? parsed.rev : 0,
      savedAt: typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0,
      floor: typeof run.floor === 'number' && Number.isFinite(run.floor) ? run.floor : 1,
      phaseRank: typeof run.phase === 'string' ? (LAB_PHASE_RANK[run.phase] ?? 0) : 0,
      matches: fight && typeof fight.matches === 'number' && Number.isFinite(fight.matches) ? fight.matches : 0,
      foeHp: fight && typeof fight.foeHp === 'number' && Number.isFinite(fight.foeHp) ? fight.foeHp : 0,
    };
  } catch {
    return null;
  }
};

/**
 * Pure-JSON recency comparator for `lab_run` so cloud hydration never downgrades a strictly newer
 * or further-progressed local climb (e.g. played offline or after an earlier oversized cloud write).
 */
export function reconcileLabRunCloudVsLocal(
  localRaw: string | undefined,
  cloudRaw: string,
): { value: string; winner: 'local' | 'cloud' } {
  const local = parseLabRunScore(localRaw);
  const cloud = parseLabRunScore(cloudRaw);
  if (!local) return { value: cloudRaw, winner: 'cloud' };
  if (!cloud) return { value: localRaw!, winner: 'local' };

  if (local.runId === cloud.runId) {
    if (local.rev !== cloud.rev && (local.rev > 0 || cloud.rev > 0)) {
      return local.rev > cloud.rev ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
    }
    if (local.floor !== cloud.floor) {
      return local.floor > cloud.floor ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
    }
    if (local.phaseRank !== cloud.phaseRank) {
      return local.phaseRank > cloud.phaseRank ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
    }
    if (local.matches !== cloud.matches) {
      return local.matches > cloud.matches ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
    }
    if (local.foeHp !== cloud.foeHp) {
      return local.foeHp < cloud.foeHp ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
    }
    if (local.savedAt > cloud.savedAt) return { value: localRaw!, winner: 'local' };
    return { value: cloudRaw, winner: 'cloud' };
  }

  // Distinct climbs: prefer whichever has the strictly newer wall-clock timestamp when present.
  if (local.savedAt > 0 && cloud.savedAt > 0 && local.savedAt !== cloud.savedAt) {
    return local.savedAt > cloud.savedAt ? { value: localRaw!, winner: 'local' } : { value: cloudRaw, winner: 'cloud' };
  }
  return { value: cloudRaw, winner: 'cloud' };
}

/** Monotonic union merge for `summit_progress` so neither local nor cloud unlocks are ever lost. */
export function mergeSummitProgressCloudVsLocal(
  localRaw: string | undefined,
  cloudRaw: string,
): { value: string; changedCloud: boolean } {
  if (!localRaw) return { value: cloudRaw, changedCloud: false };
  try {
    const local = JSON.parse(localRaw) as Record<string, unknown>;
    const cloud = JSON.parse(cloudRaw) as Record<string, unknown>;
    if (!isPlainObj(local)) return { value: cloudRaw, changedCloud: false };
    if (!isPlainObj(cloud)) return { value: localRaw, changedCloud: true };

    const unionStrings = (a: unknown, b: unknown): string[] => {
      const out = new Set<string>();
      if (Array.isArray(a)) for (const x of a) if (typeof x === 'string') out.add(x);
      if (Array.isArray(b)) for (const x of b) if (typeof x === 'string') out.add(x);
      return [...out];
    };

    const mergeWins = (a: unknown, b: unknown): Record<string, Record<string, number>> => {
      const out: Record<string, Record<string, number>> = {};
      const absorb = (src: unknown) => {
        if (!isPlainObj(src)) return;
        for (const [hero, diffs] of Object.entries(src)) {
          if (hero === '__proto__' || hero === 'constructor' || hero === 'prototype' || !isPlainObj(diffs)) continue;
          const dst = out[hero] ?? (out[hero] = {});
          for (const [diff, cnt] of Object.entries(diffs)) {
            if (diff === '__proto__' || diff === 'constructor' || diff === 'prototype') continue;
            if (typeof cnt !== 'number' || !Number.isFinite(cnt) || cnt <= 0) continue;
            dst[diff] = Math.max(dst[diff] ?? 0, Math.floor(cnt));
          }
        }
      };
      absorb(cloud.wins);
      absorb(local.wins);
      return out;
    };

    const mergePractice = (a: unknown, b: unknown): Record<string, number> => {
      const out: Record<string, number> = {};
      const absorb = (src: unknown) => {
        if (!isPlainObj(src)) return;
        for (const [k, v] of Object.entries(src)) {
          if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
          if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) continue;
          out[k] = Math.max(out[k] ?? 0, Math.floor(v));
        }
      };
      absorb(a);
      absorb(b);
      return out;
    };

    const localClimbs = typeof local.climbs === 'number' && Number.isFinite(local.climbs) ? local.climbs : 0;
    const cloudClimbs = typeof cloud.climbs === 'number' && Number.isFinite(cloud.climbs) ? cloud.climbs : 0;
    const preferLocalMeta = localClimbs >= cloudClimbs;

    const merged: Record<string, unknown> = {
      ...cloud,
      v: 1,
      heroes: unionStrings(cloud.heroes, local.heroes),
      items: unionStrings(cloud.items, local.items),
      wins: mergeWins(cloud.wins, local.wins),
      demoDone: Boolean(cloud.demoDone || local.demoDone),
      climbs: Math.max(localClimbs, cloudClimbs),
      lastHero: (preferLocalMeta ? local.lastHero : cloud.lastHero) ?? local.lastHero ?? cloud.lastHero ?? null,
      lastDifficulty: (preferLocalMeta ? local.lastDifficulty : cloud.lastDifficulty) ?? cloud.lastDifficulty ?? local.lastDifficulty ?? 'standard',
      rewards: (preferLocalMeta ? local.rewards : cloud.rewards) ?? local.rewards ?? cloud.rewards ?? null,
      taught: unionStrings(cloud.taught, local.taught),
      practice: mergePractice(cloud.practice, local.practice),
    };

    const mergedStr = JSON.stringify(merged);
    return { value: mergedStr, changedCloud: mergedStr !== cloudRaw };
  } catch {
    return { value: cloudRaw, changedCloud: false };
  }
}

/** Monotonic unlock-set merge for `trioevo_wardrobe_v1` so cosmetics earned locally or in cloud are both kept. */
export function mergeWardrobeCloudVsLocal(
  localRaw: string | undefined,
  cloudRaw: string,
): { value: string; changedCloud: boolean } {
  if (!localRaw) return { value: cloudRaw, changedCloud: false };
  try {
    const local = JSON.parse(localRaw) as Record<string, unknown>;
    const cloud = JSON.parse(cloudRaw) as Record<string, unknown>;
    if (!isPlainObj(local)) return { value: cloudRaw, changedCloud: false };
    if (!isPlainObj(cloud)) return { value: localRaw, changedCloud: true };

    const unionArr = (a: unknown, b: unknown): string[] => {
      const out = new Set<string>();
      if (Array.isArray(a)) for (const x of a) if (typeof x === 'string') out.add(x);
      if (Array.isArray(b)) for (const x of b) if (typeof x === 'string') out.add(x);
      return [...out];
    };

    const localLoadouts = isPlainObj(local.loadouts) ? local.loadouts : {};
    const cloudLoadouts = isPlainObj(cloud.loadouts) ? cloud.loadouts : {};
    const mergedLoadouts: Record<string, unknown> = { ...cloudLoadouts };
    for (const [charId, lo] of Object.entries(localLoadouts)) {
      if (charId === '__proto__' || charId === 'constructor' || charId === 'prototype') continue;
      if (!mergedLoadouts[charId]) {
        mergedLoadouts[charId] = lo;
      } else if (isPlainObj(lo) && isPlainObj(mergedLoadouts[charId])) {
        const cloudChar = mergedLoadouts[charId] as Record<string, unknown>;
        const cloudHasAny = Boolean(cloudChar.hat || cloudChar.eyewear || cloudChar.neck || cloudChar.outfit || cloudChar.cape || cloudChar.prop);
        const localHasAny = Boolean(lo.hat || lo.eyewear || lo.neck || lo.outfit || lo.cape || lo.prop);
        if (!cloudHasAny && localHasAny) mergedLoadouts[charId] = lo;
      }
    }

    const merged = {
      ...cloud,
      version: Math.max(Number(cloud.version) || 3, Number(local.version) || 3),
      loadouts: mergedLoadouts,
      unlockedAssets: unionArr(cloud.unlockedAssets, local.unlockedAssets),
      unseenUnlockedAssets: unionArr(cloud.unseenUnlockedAssets, local.unseenUnlockedAssets),
    };
    const mergedStr = JSON.stringify(merged);
    return { value: mergedStr, changedCloud: mergedStr !== cloudRaw };
  } catch {
    return { value: cloudRaw, changedCloud: false };
  }
}

/** Pure-JSON aggressive compaction for oversized Endless `lab_run` cloud pushes (zero engine imports). */
const compactLabRunJsonForCloud = (raw: string): string | null => {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!isPlainObj(parsed) || !isPlainObj(parsed.run)) return null;
    const run = { ...parsed.run } as Record<string, unknown>;
    run.lastFloorHistory = [];
    if (isPlainObj(run.stats)) {
      run.stats = { ...run.stats, lastShopLog: null };
    }
    if (isPlainObj(run.floorEntrySnapshot) && isPlainObj(run.floorEntrySnapshot.stats)) {
      run.floorEntrySnapshot = {
        ...run.floorEntrySnapshot,
        stats: { ...run.floorEntrySnapshot.stats, activeShopLog: null, lastShopLog: null },
      };
    }
    const fight = isPlainObj(parsed.fight)
      ? { ...parsed.fight, lastChain: [], matchHistory: [] }
      : parsed.fight;
    return JSON.stringify({ ...parsed, run, fight });
  } catch {
    return null;
  }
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
  const pushBackToCloud: [string, string][] = [];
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
          } else if (key === 'lab_run') {
            const localVal = store.getString?.(key);
            const reconciled = reconcileLabRunCloudVsLocal(localVal, cloudVal);
            if (reconciled.winner === 'local') {
              pushBackToCloud.push([key, reconciled.value]);
              continue;
            }
            store.set?.(key, reconciled.value);
          } else if (key === 'summit_progress') {
            const localVal = store.getString?.(key);
            const merged = mergeSummitProgressCloudVsLocal(localVal, cloudVal);
            store.set?.(key, merged.value);
            if (merged.changedCloud) pushBackToCloud.push([key, merged.value]);
          } else if (key === 'trioevo_wardrobe_v1') {
            const localVal = store.getString?.(key);
            const merged = mergeWardrobeCloudVsLocal(localVal, cloudVal);
            store.set?.(key, merged.value);
            if (merged.changedCloud) pushBackToCloud.push([key, merged.value]);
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

  if (pushBackToCloud.length > 0 && activeDataModule && !dataModuleDisabled) {
    for (const [k, v] of pushBackToCloud) pendingOps.set(k, v);
    scheduleFlush();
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

    let payloadToSync = val;
    let nextEntrySize = entryOverheadBytes(key, payloadToSync);
    const prevEntrySize = mirroredBytes.get(key) ?? 0;
    let projectedTotal = totalMirroredBytes() - prevEntrySize + nextEntrySize;
    if (projectedTotal > MAX_CRAZYGAMES_DATA_BYTES && key === 'lab_run') {
      const compacted = compactLabRunJsonForCloud(payloadToSync);
      if (compacted) {
        payloadToSync = compacted;
        nextEntrySize = entryOverheadBytes(key, payloadToSync);
        projectedTotal = totalMirroredBytes() - prevEntrySize + nextEntrySize;
      }
    }
    if (projectedTotal > MAX_CRAZYGAMES_DATA_BYTES) {
      // Respect the safe < 900 KB cap rather than tripping CrazyGames' 1 MB `dataLimitExcedeed` wall.
      continue;
    }

    try {
      mod.setItem(key, payloadToSync);
      mirroredBytes.set(key, nextEntrySize);
    } catch (err) {
      const code = extractErrorCode(err);
      if (code === 'dataModuleDisabled') {
        dataModuleDisabled = true;
        activeDataModule = null;
        break;
      }
      if (code === 'dataLimitExcedeed' || code === 'dataLimitExceeded') {
        if (key === 'lab_run' && payloadToSync === val) {
          const compacted = compactLabRunJsonForCloud(val);
          if (compacted && compacted.length < val.length) {
            try {
              mod.setItem(key, compacted);
              mirroredBytes.set(key, entryOverheadBytes(key, compacted));
            } catch {
              /* leave existing cloud entries intact */
            }
          }
        }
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
