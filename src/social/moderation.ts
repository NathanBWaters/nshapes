/**
 * Lightweight Client-Side Display-Name Filtering, Local Blocklist & Reporting
 * Helpers for Global Leaderboards & Shared Replays (Apple Guideline 1.2 UGC compliance).
 *
 * - Blocks saving objectionable display names in `updateSocialProfile`.
 * - Redacts objectionable remote display names to `'Trail Critter'` on display.
 * - Persists a local MMKV blocklist so players can immediately hide/block any
 *   other player from Global & Friends leaderboards and restore them anytime.
 * - Generates a clean HTTPS report link anchored on `getStoreConfig().supportUrl`.
 */
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { getStoreConfig } from '@/utils/storeUrls';
import {
  containsObjectionableLanguage,
  isProfaneText,
  safeDisplayNameForViewer,
} from './username';

export { containsObjectionableLanguage, isProfaneText, safeDisplayNameForViewer };

const BLOCKED_PLAYERS_KEY = 'nshapes_social_blocked_players_v1';

export interface BlockedSocialPlayer {
  playerId: string;
  displayName: string;
  blockedAt: number;
}

/** Builds an HTTPS moderation report link anchored on the app's configured Support URL. */
export function buildLeaderboardReportUrl(target: {
  playerId: string;
  displayName?: string;
  scope?: string;
  replayId?: string;
}): string {
  const base = getStoreConfig().supportUrl;
  const pairs: [string, string][] = [
    ['report', 'leaderboard_name'],
    ['playerId', target.playerId.slice(0, 64)],
  ];
  if (target.replayId) pairs.push(['replayId', target.replayId.slice(0, 24)]);
  if (target.scope) pairs.push(['scope', target.scope.slice(0, 48)]);
  const query = pairs
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}${query}`;
}

type BlocklistListener = (players: BlockedSocialPlayer[]) => void;
const blocklistListeners = new Set<BlocklistListener>();

function notifyBlocklist(players: BlockedSocialPlayer[]) {
  blocklistListeners.forEach(fn => {
    try {
      fn(players);
    } catch {
      // ignore subscriber errors
    }
  });
}

function saveBlocklist(players: BlockedSocialPlayer[]): void {
  try {
    storage.set(BLOCKED_PLAYERS_KEY, JSON.stringify(players));
  } catch {
    // non-fatal
  }
  notifyBlocklist(players);
}

export const BlockedSocialPlayersStorage = {
  load(): BlockedSocialPlayer[] {
    try {
      const raw = storage.getString(BLOCKED_PLAYERS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (entry): entry is BlockedSocialPlayer =>
          Boolean(entry) &&
          typeof entry.playerId === 'string' &&
          entry.playerId.trim().length > 0 &&
          typeof entry.displayName === 'string' &&
          typeof entry.blockedAt === 'number',
      );
    } catch {
      return [];
    }
  },

  getIds(): Set<string> {
    return new Set(BlockedSocialPlayersStorage.load().map(p => p.playerId));
  },

  isBlocked(playerId: string): boolean {
    return BlockedSocialPlayersStorage.getIds().has(playerId);
  },

  block(playerId: string, displayName?: string): BlockedSocialPlayer[] {
    const cleanId = playerId.trim();
    if (!cleanId) return BlockedSocialPlayersStorage.load();
    const existing = BlockedSocialPlayersStorage.load();
    if (existing.some(p => p.playerId === cleanId)) return existing;
    const next: BlockedSocialPlayer[] = [
      {
        playerId: cleanId,
        displayName: safeDisplayNameForViewer(displayName),
        blockedAt: Date.now(),
      },
      ...existing,
    ].slice(0, 200);
    saveBlocklist(next);
    return next;
  },

  unblock(playerId: string): BlockedSocialPlayer[] {
    const next = BlockedSocialPlayersStorage.load().filter(p => p.playerId !== playerId);
    saveBlocklist(next);
    return next;
  },

  clear(): void {
    safeStorageRemove(storage, BLOCKED_PLAYERS_KEY);
    notifyBlocklist([]);
  },

  subscribe(listener: BlocklistListener): () => void {
    blocklistListeners.add(listener);
    return () => {
      blocklistListeners.delete(listener);
    };
  },
};
