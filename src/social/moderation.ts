/**
 * Client-side Display-Name Filtering, Local Blocklist & Report Links (Apple Guideline 1.2).
 */
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { getStoreConfig } from '@/utils/storeUrls';
import { containsObjectionableLanguage, isProfaneText, safeDisplayNameForViewer } from './username';

export { containsObjectionableLanguage, isProfaneText, safeDisplayNameForViewer };

const BLOCKED_KEY = 'nshapes_social_blocked_players_v1';

export interface BlockedSocialPlayer { playerId: string; displayName: string; blockedAt: number }

export function buildLeaderboardReportUrl(target: { playerId: string; displayName?: string; scope?: string; replayId?: string }): string {
  const base = getStoreConfig().supportUrl;
  const pairs: [string, string][] = [
    ['report', 'leaderboard_name'],
    ['playerId', target.playerId.slice(0, 64)],
    ...(target.replayId ? ([['replayId', target.replayId.slice(0, 24)]] as [string, string][]) : []),
    ...(target.scope ? ([['scope', target.scope.slice(0, 48)]] as [string, string][]) : []),
  ];
  const query = pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return `${base}${base.includes('?') ? '&' : '?'}${query}`;
}

type BlocklistListener = (players: BlockedSocialPlayer[]) => void;
const blocklistListeners = new Set<BlocklistListener>();

function saveAndNotify(players: BlockedSocialPlayer[], persist = true): void {
  if (persist) { try { storage.set(BLOCKED_KEY, JSON.stringify(players)); } catch { /* non-fatal */ } }
  blocklistListeners.forEach(fn => { try { fn(players); } catch { /* ignore */ } });
}

export const BlockedSocialPlayersStorage = {
  load(): BlockedSocialPlayer[] {
    try {
      const parsed = JSON.parse(storage.getString(BLOCKED_KEY) || 'null');
      return Array.isArray(parsed)
        ? parsed.filter((e): e is BlockedSocialPlayer =>
            Boolean(e && typeof e.playerId === 'string' && e.playerId.trim() && typeof e.displayName === 'string' && typeof e.blockedAt === 'number'))
        : [];
    } catch { return []; }
  },
  getIds: (): Set<string> => new Set(BlockedSocialPlayersStorage.load().map(p => p.playerId)),
  isBlocked: (playerId: string): boolean => BlockedSocialPlayersStorage.getIds().has(playerId),
  block(playerId: string, displayName?: string): BlockedSocialPlayer[] {
    const cleanId = playerId.trim();
    const existing = BlockedSocialPlayersStorage.load();
    if (!cleanId || existing.some(p => p.playerId === cleanId)) return existing;
    const next = [{ playerId: cleanId, displayName: safeDisplayNameForViewer(displayName), blockedAt: Date.now() }, ...existing].slice(0, 200);
    saveAndNotify(next);
    return next;
  },
  unblock(playerId: string): BlockedSocialPlayer[] {
    const next = BlockedSocialPlayersStorage.load().filter(p => p.playerId !== playerId);
    saveAndNotify(next);
    return next;
  },
  clear(): void {
    safeStorageRemove(storage, BLOCKED_KEY);
    saveAndNotify([], false);
  },
  subscribe(listener: BlocklistListener): () => void {
    blocklistListeners.add(listener);
    return () => blocklistListeners.delete(listener);
  },
};
