/**
 * Shared Quota-Safe Storage Eviction & Write Rescue (`src/utils/storageQuota.ts`).
 *
 * Keeps critical player state (active climb, permanent unlocks, wardrobe, souvenirs,
 * backup restores, and user preferences) safe when `localStorage` / MMKV approaches
 * browser quota limits (~5 MB on iOS Safari / embedded WebViews) by evicting ONLY
 * disposable caches, retired-mode remnants, quarantine blobs, and expired Co-Op
 * room snapshots before retrying a failed write.
 *
 * Pure utility with zero imports from `src/lab/*` or `src/utils/storage.ts` so every
 * store can share it without circular dependencies or startup bundle bloat.
 */
import type { StorageLike } from './storageHelpers';

const removeKey = (store: StorageLike, key: string): void => {
  try {
    if (typeof store.remove === 'function') store.remove(key);
    else if (typeof store.delete === 'function') store.delete(key);
    else if (typeof store.set === 'function') store.set(key, '');
  } catch { /* ignore */ }
};

export const COOP_RUN_SNAPSHOT_PREFIX = 'trioevo_peak_coop_run_v1_';
export const COOP_RESUMABLE_SESSION_PREFIX = 'peak_coop_resumable_v1_';
export const COOP_SNAPSHOT_TTL_MS = 6 * 60 * 60 * 1000;
const AGGRESSIVE_COOP_SNAPSHOT_MAX_AGE_MS = 10 * 60 * 1000;

/** Disposable / retired-mode caches safe to evict first whenever storage approaches quota. */
export const DISPOSABLE_STORAGE_KEYS: readonly string[] = [
  'analytics_local_history',
  'adventure_v2_history',
  'trioevo_lab_run_v1_unreadable',
  'trioevo_lab_progress_v1_unreadable',
  'adventure_v2_save_unreadable',
  'spire_v1_meta_unreadable',
];

/** Last-resort telemetry queue evicted only if Stage-1 cleanup still fails a critical write. */
export const LAST_RESORT_DISPOSABLE_KEYS: readonly string[] = ['analytics_queue'];

const parseTimestampFromJson = (raw: string | undefined): number | null => {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { savedAt?: unknown; exitedAt?: unknown } | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const ts = typeof parsed.exitedAt === 'number'
      ? parsed.exitedAt
      : typeof parsed.savedAt === 'number'
        ? parsed.savedAt
        : null;
    return ts !== null && Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
};

/**
 * Sweeps expired or corrupted Co-Op room snapshots (`trioevo_peak_coop_run_v1_*` and
 * `peak_coop_resumable_v1_*`) so orphaned co-op runs never accumulate and exhaust quota.
 */
export function sweepExpiredCoopStorageKeys(
  store: StorageLike | null | undefined,
  opts?: {
    nowMs?: number;
    ttlMs?: number;
    keepMaxSnapshots?: number;
    excludeKey?: string;
  },
): number {
  if (!store || typeof store.getAllKeys !== 'function') return 0;
  const nowMs = opts?.nowMs ?? Date.now();
  const ttlMs = opts?.ttlMs ?? COOP_SNAPSHOT_TTL_MS;
  const excludeKey = opts?.excludeKey;
  let removed = 0;

  let keys: string[];
  try {
    keys = store.getAllKeys();
  } catch {
    return 0;
  }

  const survivingSnapshots: { key: string; savedAt: number }[] = [];

  for (const key of keys) {
    if (key === excludeKey) continue;
    const isRunSnap = key.startsWith(COOP_RUN_SNAPSHOT_PREFIX);
    const isResumable = key.startsWith(COOP_RESUMABLE_SESSION_PREFIX);
    if (!isRunSnap && !isResumable) continue;

    let raw: string | undefined;
    try {
      raw = store.getString?.(key);
    } catch {
      raw = undefined;
    }

    const ts = parseTimestampFromJson(raw);
    const isExpired = ts === null || nowMs - ts > ttlMs;
    if (isExpired) {
      removeKey(store, key);
      removed += 1;
    } else if (isRunSnap) {
      survivingSnapshots.push({ key, savedAt: ts });
    }
  }

  const keepMax = opts?.keepMaxSnapshots;
  if (typeof keepMax === 'number' && keepMax >= 0 && survivingSnapshots.length > keepMax) {
    survivingSnapshots.sort((a, b) => b.savedAt - a.savedAt);
    for (let i = keepMax; i < survivingSnapshots.length; i++) {
      removeKey(store, survivingSnapshots[i].key);
      removed += 1;
    }
  }

  return removed;
}

/**
 * Evicts disposable caches and orphaned Co-Op snapshots from `store`.
 * Never removes canonical player progress, wardrobe, souvenirs, or active climb saves.
 */
export function evictDisposableStorageCaches(
  store: StorageLike | null | undefined,
  opts?: { aggressive?: boolean; excludeKey?: string; nowMs?: number },
): number {
  if (!store) return 0;
  let removed = 0;
  const excludeKey = opts?.excludeKey;

  for (const key of DISPOSABLE_STORAGE_KEYS) {
    if (key === excludeKey) continue;
    removeKey(store, key);
    removed += 1;
  }

  removed += sweepExpiredCoopStorageKeys(store, {
    nowMs: opts?.nowMs,
    ttlMs: opts?.aggressive ? AGGRESSIVE_COOP_SNAPSHOT_MAX_AGE_MS : COOP_SNAPSHOT_TTL_MS,
    keepMaxSnapshots: opts?.aggressive ? 1 : 3,
    excludeKey,
  });

  if (opts?.aggressive) {
    for (const key of LAST_RESORT_DISPOSABLE_KEYS) {
      if (key === excludeKey) continue;
      removeKey(store, key);
      removed += 1;
    }
  }

  return removed;
}

export interface StorageWriteResult {
  ok: boolean;
  rescued: boolean;
  error: unknown | null;
}

/**
 * Writes `key -> value` to `store`, automatically rescuing `QuotaExceededError` by evicting
 * disposable analytics/retired/expired Co-Op caches and retrying before surfacing failure.
 */
export function safeStorageSetWithRescue(
  store: StorageLike | null | undefined,
  key: string,
  value: string | number | boolean,
  opts?: { aggressive?: boolean },
): StorageWriteResult {
  if (!store || typeof store.set !== 'function') {
    return { ok: false, rescued: false, error: new Error('storage unavailable') };
  }

  let lastErr: unknown = null;
  const tryWrite = (): boolean => {
    try {
      store.set!(key, value);
      return true;
    } catch (err) {
      lastErr = err;
      return false;
    }
  };

  if (tryWrite()) return { ok: true, rescued: false, error: null };

  // Stage 1 Rescue: clear disposable caches & expired Co-Op room snapshots.
  evictDisposableStorageCaches(store, { aggressive: false, excludeKey: key });
  if (tryWrite()) return { ok: true, rescued: true, error: null };

  // Stage 2 Rescue (unless opted out): also clear queued telemetry & stale Co-Op snapshots.
  if (opts?.aggressive !== false) {
    evictDisposableStorageCaches(store, { aggressive: true, excludeKey: key });
    if (tryWrite()) return { ok: true, rescued: true, error: null };
  }

  return { ok: false, rescued: false, error: lastErr };
}
