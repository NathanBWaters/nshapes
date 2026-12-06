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
import { sanitizeDisplayName } from './protocol';

const BLOCKED_PLAYERS_KEY = 'nshapes_social_blocked_players_v1';

export interface BlockedSocialPlayer {
  playerId: string;
  displayName: string;
  blockedAt: number;
}

/**
 * Unambiguous severe profanity / hate-speech / explicit terms checked on word
 * boundaries (after normalizing leetspeak & punctuation) so normal words and
 * animal names (`Swift Tabby`, `Classic`, `Bass`, etc.) never false-positive.
 */
const BLOCKED_WORD_TERMS: readonly string[] = [
  'fuck',
  'fucker',
  'fucking',
  'motherfucker',
  'shit',
  'bullshit',
  'bitch',
  'bastard',
  'asshole',
  'dumbass',
  'jackass',
  'dickhead',
  'cocksucker',
  'cunt',
  'slut',
  'whore',
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'retard',
  'retarded',
  'kike',
  'chink',
  'spic',
  'wetback',
  'tranny',
  'nazi',
  'hitler',
  'rape',
  'rapist',
  'pedo',
  'pedophile',
  'porn',
  'pornhub',
  'penis',
  'vagina',
  'blowjob',
  'handjob',
  'jizz',
  'kys',
];

/** Severe roots that should also be caught even when concatenated without spaces. */
const BLOCKED_SUBSTRING_TERMS: readonly string[] = [
  'fuck',
  'shit',
  'bitch',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'nazi',
  'hitler',
  'pedophile',
  'pornhub',
  'cocksucker',
  'motherfucker',
  'asshole',
  'dickhead',
];

const LEET_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '!': 'i',
  '3': 'e',
  '4': 'a',
  '@': 'a',
  '5': 's',
  '$': 's',
  '7': 't',
  '8': 'b',
};

function normalizeForFilter(raw: string): string {
  const lowered = raw.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  let mapped = '';
  for (let i = 0; i < lowered.length; i++) {
    const ch = lowered[i];
    mapped += LEET_MAP[ch] ?? ch;
  }
  return mapped;
}

function collapseRepeats(token: string): string {
  return token.replace(/(.)\1{2,}/g, '$1$1');
}

const WORD_SET = new Set<string>(BLOCKED_WORD_TERMS);

/** Returns true when a user-entered or remote display name contains objectionable language. */
export function containsObjectionableLanguage(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const normalized = normalizeForFilter(raw);
  const tokens = normalized
    .split(/[^a-z]+/)
    .map(t => t.trim())
    .filter(Boolean);

  for (const token of tokens) {
    const collapsed = collapseRepeats(token);
    if (WORD_SET.has(token) || WORD_SET.has(collapsed)) {
      return true;
    }
    // Also check collapsing all repeats down to single chars (e.g. "fuuuuck" -> "fuck")
    const singleCollapsed = token.replace(/(.)\1+/g, '$1');
    if (WORD_SET.has(singleCollapsed)) {
      return true;
    }
  }

  // Catch spaced-out or concatenated severe slurs/profanity (e.g. "f.u.c.k" or "superfuck99")
  const compact = normalized.replace(/[^a-z]/g, '');
  const compactCollapsed = collapseRepeats(compact);
  const compactSingle = compact.replace(/(.)\1+/g, '$1');
  for (const root of BLOCKED_SUBSTRING_TERMS) {
    if (
      compact.includes(root) ||
      compactCollapsed.includes(root) ||
      compactSingle.includes(root)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Returns a clean, family-friendly display name for UI rendering on Leaderboards,
 * Rival Cards, and Shared Replays. Replaces objectionable remote names with
 * `'Trail Critter'`.
 */
export function safeDisplayNameForViewer(raw?: string | null): string {
  const cleaned = sanitizeDisplayName(raw);
  return containsObjectionableLanguage(cleaned) ? 'Trail Critter' : cleaned;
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
