/**
 * Your seat in a team, kept on this device: what it takes to come back after a dropped connection, a closed app or a
 * tap on Leave. On its own, so that the menu can ask for it without loading the co-op client.
 */
import type { CharacterName } from '@/types';
import { migrateCharacterName } from '@/utils/fighterMigration';
import { storage } from '@/utils/storage';
import { safeStorageSetWithRescue } from '@/utils/storageQuota';

export const COOP_RESUMABLE_SESSION_TTL_MS = 6 * 60 * 60 * 1000;
/** The room server forgets a team nobody has been in for half an hour. */
const COMEBACK_MS = 25 * 60 * 1000;

export interface StoredCoopSessionBase {
  roomCode: string; playerId: string; sessionToken?: string | null;
  fighter: CharacterName; savedAt?: number; exitedAt?: number;
}

const getSessionStorage = (): Storage | null => {
  try { return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null; } catch { return null; }
};

export function createCoopSessionStorage<TSession extends StoredCoopSessionBase>(opts: {
  sessionKeyPrefix: string; persistentKeyPrefix: string; ttlMs?: number;
  parseExtra?: (parsed: Partial<TSession>) => Partial<TSession>; requirePersistentTimestampOnWeb?: boolean;
}) {
  const ttlMs = opts.ttlMs ?? COOP_RESUMABLE_SESSION_TTL_MS;
  const parse = (code: string, raw: string | null | undefined): TSession | null => {
    if (!raw) return null;
    try {
      const p = JSON.parse(raw) as Partial<TSession>;
      if (!p || typeof p.playerId !== 'string' || typeof p.fighter !== 'string') return null;
      return {
        ...(opts.parseExtra ? opts.parseExtra(p) : {}),
        roomCode: code, playerId: p.playerId, sessionToken: p.sessionToken ?? null,
        fighter: migrateCharacterName(p.fighter),
        ...(typeof p.exitedAt === 'number' ? { exitedAt: p.exitedAt } : {}),
        ...(typeof p.savedAt === 'number' ? { savedAt: p.savedAt } : {}),
      } as TSession;
    } catch { return null; }
  };

  const load = (code: string): TSession | null => {
    const ss = getSessionStorage();
    if (ss) {
      try { const s = parse(code, ss.getItem(`${opts.sessionKeyPrefix}${code}`)); if (s) return s; } catch { /* ignore */ }
    }
    try {
      const persistent = parse(code, storage.getString(`${opts.persistentKeyPrefix}${code}`));
      if (!persistent) return null;
      const ts = persistent.exitedAt ?? persistent.savedAt;
      if (typeof ts === 'number' && Date.now() - ts > ttlMs) { storage.remove(`${opts.persistentKeyPrefix}${code}`); return null; }
      if (!opts.requirePersistentTimestampOnWeb || !ss || typeof ts === 'number') return persistent;
    } catch { /* ignore */ }
    return null;
  };

  const save = (session: TSession, saveOpts?: { persistent?: boolean }): void => {
    const payload = JSON.stringify(session);
    const ss = getSessionStorage();
    if (ss) { try { ss.setItem(`${opts.sessionKeyPrefix}${session.roomCode}`, payload); } catch { /* ignore */ } }
    if (saveOpts?.persistent === true || (saveOpts?.persistent !== false && !ss)) {
      safeStorageSetWithRescue(storage, `${opts.persistentKeyPrefix}${session.roomCode}`, payload, { aggressive: false });
    }
  };

  const clearPersistent = (code?: string | null): void => {
    if (code) { try { storage.remove(`${opts.persistentKeyPrefix}${code}`); } catch { /* ignore */ } }
  };

  const clear = (code?: string | null): void => {
    if (!code) return;
    const ss = getSessionStorage();
    if (ss) { try { ss.removeItem(`${opts.sessionKeyPrefix}${code}`); } catch { /* ignore */ } }
    clearPersistent(code);
  };

  const sweepExpired = (nowMs = Date.now()): number => {
    let removed = 0;
    try {
      const getAllKeys = (storage as { getAllKeys?: () => string[] }).getAllKeys;
      if (typeof getAllKeys !== 'function') return 0;
      const keys = getAllKeys();
      for (const key of keys) {
        if (!key.startsWith(opts.persistentKeyPrefix)) continue;
        const code = key.slice(opts.persistentKeyPrefix.length);
        const raw = storage.getString(key);
        const parsed = parse(code, raw);
        const ts = parsed?.exitedAt ?? parsed?.savedAt;
        const expired = !parsed || (typeof ts === 'number' ? nowMs - ts > ttlMs : Boolean(opts.requirePersistentTimestampOnWeb));
        if (expired) {
          storage.remove(key);
          removed += 1;
        }
      }
    } catch { /* ignore */ }
    return removed;
  };

  /** The climb you were last in, if that is not long ago: the way back to your friends. */
  const newest = (maxAgeMs: number, nowMs = Date.now()): TSession | null => {
    let best: TSession | null = null, bestTs = nowMs - maxAgeMs;
    try {
      for (const key of (storage as { getAllKeys?: () => string[] }).getAllKeys?.() ?? []) {
        if (!key.startsWith(opts.persistentKeyPrefix)) continue;
        const s = parse(key.slice(opts.persistentKeyPrefix.length), storage.getString(key));
        const ts = s?.exitedAt ?? s?.savedAt ?? 0;
        if (s && ts > bestTs) { best = s; bestTs = ts; }
      }
    } catch { /* ignore */ }
    return best;
  };

  return { load, save, clear, clearPersistent, sweepExpired, newest };
}

export const labSeats = createCoopSessionStorage<StoredCoopSessionBase>({
  sessionKeyPrefix: 'trioevo_peak_coop_v1_',
  persistentKeyPrefix: 'peak_coop_resumable_v1_',
  requirePersistentTimestampOnWeb: true,
});

export interface CoopComeback { code: string; fighter: CharacterName }

/** The climb your friends may still be in. */
export const findCoopComeback = (): CoopComeback | null => {
  const last = labSeats.newest(COMEBACK_MS);
  return last ? { code: last.roomCode, fighter: last.fighter } : null;
};
