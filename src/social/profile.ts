/**
 * Zero-Login Local Social Profile & Cached Friends Storage (MMKV).
 *
 * Works seamlessly across Web, iOS, Android, and Steam with zero email or
 * password required: a signed device token is minted once by `SocialHub` and
 * persisted locally alongside displayName, critter badge, and 6-char friendCode.
 */
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { normalizeFighterName } from '@/utils/fighterMigration';
import {
  sanitizeDisplayName,
  type SocialFriendEntry,
  type SocialProfileWithToken,
} from './protocol';

const PROFILE_KEY = 'nshapes_social_profile_v1';
const FRIENDS_KEY = 'nshapes_social_friends_v1';

const ADJECTIVES = [
  'Swift',
  'Clever',
  'Sunny',
  'Bold',
  'Lucky',
  'Crisp',
  'Bright',
  'Nimble',
  'Starry',
  'Breezy',
] as const;

const NOUNS = [
  'Tabby',
  'Fox',
  'Corgi',
  'Panda',
  'Penguin',
  'Axolotl',
  'Comet',
  'Prism',
  'Meadow',
  'Spark',
] as const;

export function generateDefaultDisplayName(): string {
  const seed = Math.floor(Math.random() * 10000);
  const adj = ADJECTIVES[seed % ADJECTIVES.length];
  const noun = NOUNS[Math.floor(seed / ADJECTIVES.length) % NOUNS.length];
  return `${adj} ${noun}`;
}

type ProfileListener = (profile: SocialProfileWithToken | null) => void;
const listeners = new Set<ProfileListener>();

function notify(profile: SocialProfileWithToken | null) {
  listeners.forEach(fn => {
    try {
      fn(profile);
    } catch {
      // ignore listener errors
    }
  });
}

export const SocialProfileStorage = {
  load(): SocialProfileWithToken | null {
    try {
      const raw = storage.getString(PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SocialProfileWithToken>;
      if (
        typeof parsed?.playerId === 'string' &&
        typeof parsed?.token === 'string' &&
        typeof parsed?.friendCode === 'string'
      ) {
        return {
          playerId: parsed.playerId,
          token: parsed.token,
          friendCode: parsed.friendCode,
          displayName: sanitizeDisplayName(parsed.displayName),
          fighter:
            typeof parsed.fighter === 'string' && parsed.fighter
              ? normalizeFighterName(parsed.fighter)
              : 'Orange Tabby',
          createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
          updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  save(profile: SocialProfileWithToken): void {
    try {
      storage.set(PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // non-fatal
    }
    notify(profile);
  },

  clear(): void {
    safeStorageRemove(storage, PROFILE_KEY);
    safeStorageRemove(storage, FRIENDS_KEY);
    notify(null);
  },

  subscribe(listener: ProfileListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  loadFriends(): SocialFriendEntry[] {
    try {
      const raw = storage.getString(FRIENDS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as unknown[])
            .filter(
              (f): f is SocialFriendEntry =>
                Boolean(
                  f &&
                    typeof f === 'object' &&
                    typeof (f as SocialFriendEntry).playerId === 'string' &&
                    (f as SocialFriendEntry).playerId.length > 0 &&
                    typeof (f as SocialFriendEntry).displayName === 'string',
                ),
            )
            .map(f => ({
              ...f,
              fighter: typeof f.fighter === 'string' && f.fighter ? normalizeFighterName(f.fighter) : 'Orange Tabby',
            }))
        : [];
    } catch {
      return [];
    }
  },

  saveFriends(friends: readonly SocialFriendEntry[]): void {
    try {
      storage.set(FRIENDS_KEY, JSON.stringify(friends));
    } catch {
      // non-fatal
    }
  },
};
