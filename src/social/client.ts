/**
 * Typed HTTP Client for the NShapes SocialHub Cloudflare Worker.
 *
 * Reuses `resolveCoopServerConfig()` so production, local wrangler dev, and
 * Playwright E2E (`?coopServer=...`) all route cleanly to the exact same Worker.
 * Every call degrades gracefully offline (never blocks or crashes gameplay).
 */
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { resolveCoopServerConfig } from '@/coop/config';
import { SocialProfileStorage, generateDefaultDisplayName } from './profile';
import {
  normalizeFriendCode,
  normalizeReplayId,
  sanitizeDisplayName,
  type FrozenWardrobeSnapshot,
  type LeaderboardResponse,
  type PairFriendResponse,
  type SocialAudience,
  type SocialFriendEntry,
  type SocialMetric,
  type SocialProfile,
  type SocialProfileWithToken,
  type SocialReplayResponse,
  type SubmitRunRequest,
  type SubmitRunResponse,
} from './protocol';
import { validateUsername, type UsernameInvalidReason } from './username';

export interface SocialClientOptions {
  /** Override base HTTP server URL (e.g. from `?coopServer=` or unit tests). */
  serverBaseUrl?: string | null;
  /** Optional custom fetch implementation (useful in tests). */
  fetchImpl?: typeof fetch;
}

export function resolveSocialHttpBaseUrl(override?: string | null): string {
  const cfg = resolveCoopServerConfig({ explicitServerUrl: override ?? undefined });
  return cfg.httpBaseUrl.replace(/\/+$/, '');
}

/** Build a short, OG-preview-enabled Worker share URL (`/r/<replayId>`). */
export function buildReplayShareUrl(replayId: string, serverBaseUrl?: string | null): string {
  const clean = normalizeReplayId(replayId) ?? replayId.trim().toUpperCase();
  const base = resolveSocialHttpBaseUrl(serverBaseUrl);
  return `${base}/r/${encodeURIComponent(clean)}`;
}

/** Build a 1-tap Mutual Friend Invite URL (`?friend=<CODE>`). */
export function buildFriendInviteUrl(friendCode: string, appBaseUrl: string = DEFAULT_SHARE_BASE_URL): string {
  const clean = normalizeFriendCode(friendCode) ?? friendCode.trim().toUpperCase();
  return `${appBaseUrl.replace(/\/+$/, '')}/?friend=${encodeURIComponent(clean)}`;
}

// ─── Social Data Cache & Invalidation Bus ───────────────────────────────────

const leaderboardCache = new Map<string, LeaderboardResponse>();
const replayCache = new Map<string, SocialReplayResponse>();
const invalidationListeners = new Set<() => void>();

/** Clears cached leaderboard & replay responses and notifies mounted social views to refresh. */
export function invalidateSocialCaches(): void {
  leaderboardCache.clear();
  replayCache.clear();
  invalidationListeners.forEach(fn => {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  });
}

/** Subscribe to social data invalidation events (e.g. after username changes or run submissions). */
export function subscribeSocialInvalidation(listener: () => void): () => void {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
}

async function requestJson<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
  options: SocialClientOptions = {},
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; reason?: UsernameInvalidReason }
> {
  const base = resolveSocialHttpBaseUrl(options.serverBaseUrl);
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    return { ok: false, status: 0, error: 'Network unavailable.' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (init.token) {
    headers.Authorization = `Bearer ${init.token}`;
  }

  try {
    const res = await fetcher(`${base}${path}`, {
      ...init,
      headers,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }
    if (!res.ok) {
      const msg = typeof parsed.error === 'string' ? parsed.error : `Request failed (${res.status})`;
      const reason = typeof parsed.reason === 'string' ? (parsed.reason as UsernameInvalidReason) : undefined;
      return { ok: false, status: res.status, error: msg, ...(reason ? { reason } : {}) };
    }
    return { ok: true, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Unable to reach TrioEvo server.',
    };
  }
}

const inFlightProfileByFetch = new WeakMap<
  typeof fetch,
  Map<string, Promise<SocialProfileWithToken | null>>
>();

async function mintFreshProfile(
  params: {
    displayName: string;
    fighter: string;
    hasCustomName: boolean;
    wardrobe?: FrozenWardrobeSnapshot | null;
  },
  options: SocialClientOptions = {},
): Promise<
  | { ok: true; profile: SocialProfileWithToken }
  | { ok: false; status: number; error: string; reason?: UsernameInvalidReason }
> {
  const res = await requestJson<{ profile: SocialProfileWithToken; created: boolean }>(
    '/social/profile',
    {
      method: 'POST',
      body: JSON.stringify({
        displayName: params.displayName,
        fighter: params.fighter,
        hasCustomName: params.hasCustomName,
        ...(params.wardrobe !== undefined ? { wardrobe: params.wardrobe } : {}),
      }),
    },
    options,
  );
  if (!res.ok) return res;
  if (!res.data.profile?.token) {
    return { ok: false, status: 500, error: 'Missing session token.' };
  }
  const saved: SocialProfileWithToken = {
    ...res.data.profile,
    hasCustomName: Boolean(res.data.profile.hasCustomName ?? params.hasCustomName),
  };
  SocialProfileStorage.save(saved);
  SocialProfileStorage.savePendingUsername(null);
  return { ok: true, profile: saved };
}

/** Ensure the local device has a zero-login SocialHub profile; creates one transparently if missing. */
export async function ensureSocialProfile(
  fighter: string = 'Orange Tabby',
  preferredName?: string,
  options: SocialClientOptions = {},
): Promise<SocialProfileWithToken | null> {
  const existing = SocialProfileStorage.load();
  if (existing) {
    const pending = SocialProfileStorage.loadPendingUsername();
    if (pending && pending !== existing.displayName) {
      const synced = await updateSocialUsername(pending, { ...options, fighter: existing.fighter });
      if (synced.ok) return synced.profile;
    }
    return existing;
  }

  const fetchKey = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const baseKey = resolveSocialHttpBaseUrl(options.serverBaseUrl);
  if (fetchKey) {
    const existingPending = inFlightProfileByFetch.get(fetchKey)?.get(baseKey);
    if (existingPending) return existingPending;
  }

  const run = (async (): Promise<SocialProfileWithToken | null> => {
    const pending = SocialProfileStorage.loadPendingUsername();
    const hasCustomName = Boolean(pending);
    const displayName = pending ?? sanitizeDisplayName(preferredName ?? generateDefaultDisplayName());
    const minted = await mintFreshProfile(
      { displayName, fighter, hasCustomName },
      options,
    );
    return minted.ok ? minted.profile : null;
  })();

  if (fetchKey) {
    let byBase = inFlightProfileByFetch.get(fetchKey);
    if (!byBase) {
      byBase = new Map();
      inFlightProfileByFetch.set(fetchKey, byBase);
    }
    byBase.set(baseKey, run);
    run.finally(() => {
      if (byBase?.get(baseKey) === run) byBase.delete(baseKey);
    });
  }

  return run;
}

/** Sync the local profile with `GET /social/profile` using the stored Bearer token. */
export async function fetchSocialProfile(
  options: SocialClientOptions = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; status: number; error: string }> {
  const existing = SocialProfileStorage.load();
  if (!existing) return { ok: false, status: 401, error: 'No local profile found.' };

  const res = await requestJson<{ profile: SocialProfile }>(
    '/social/profile',
    { method: 'GET', token: existing.token },
    options,
  );
  if (!res.ok) return { ok: false, status: res.status, error: res.error };

  const full: SocialProfileWithToken = {
    playerId: res.data.profile.playerId,
    displayName: res.data.profile.displayName,
    hasCustomName: Boolean(res.data.profile.hasCustomName),
    fighter: res.data.profile.fighter,
    ...(res.data.profile.wardrobe ? { wardrobe: res.data.profile.wardrobe } : {}),
    friendCode: res.data.profile.friendCode,
    createdAt: res.data.profile.createdAt,
    updatedAt: res.data.profile.updatedAt,
    token: existing.token,
  };
  SocialProfileStorage.save(full);
  return { ok: true, profile: full };
}

export type UpdateUsernameResult =
  | { ok: true; profile: SocialProfileWithToken; synced: boolean }
  | { ok: false; error: string; reason?: UsernameInvalidReason };

/**
 * Validates and updates the player's global username via `PATCH /social/profile`
 * (or creates a profile with that name if never registered yet).
 *
 * - Rejects invalid/profane names synchronously with zero network calls.
 * - Handles stale `401` tokens transparently by re-registering with the chosen name.
 * - Updates local storage immediately (`hasCustomName: true`), notifies all
 *   `useSocialProfile()` subscribers, and invalidates cached leaderboard/replay views.
 */
export async function updateSocialUsername(
  rawName: string,
  options: SocialClientOptions & {
    fighter?: string;
    wardrobe?: FrozenWardrobeSnapshot | null;
  } = {},
): Promise<UpdateUsernameResult> {
  const validation = validateUsername(rawName);
  if (!validation.ok) {
    return { ok: false, error: validation.message, reason: validation.reason };
  }

  const normalized = validation.normalized;
  const existing = SocialProfileStorage.load();
  const fighter = options.fighter ?? existing?.fighter ?? 'Orange Tabby';

  if (!existing) {
    const minted = await mintFreshProfile(
      {
        displayName: normalized,
        fighter,
        hasCustomName: true,
        ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe } : {}),
      },
      options,
    );
    if (!minted.ok) {
      if (minted.status === 0) {
        SocialProfileStorage.savePendingUsername(normalized);
      }
      return { ok: false, error: minted.error, ...(minted.reason ? { reason: minted.reason } : {}) };
    }
    invalidateSocialCaches();
    return { ok: true, profile: minted.profile, synced: true };
  }

  // Optimistically persist locally so every screen updates immediately
  const optimistic: SocialProfileWithToken = {
    ...existing,
    displayName: normalized,
    hasCustomName: true,
    fighter,
    ...(options.wardrobe !== undefined
      ? options.wardrobe
        ? { wardrobe: options.wardrobe }
        : { wardrobe: undefined }
      : {}),
    updatedAt: Date.now(),
  };
  SocialProfileStorage.save(optimistic);

  const patchRes = await requestJson<{ profile: SocialProfile }>(
    '/social/profile',
    {
      method: 'PATCH',
      token: existing.token,
      body: JSON.stringify({
        displayName: normalized,
        ...(options.fighter ? { fighter: options.fighter } : {}),
        ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe } : {}),
      }),
    },
    options,
  );

  if (patchRes.ok) {
    const full: SocialProfileWithToken = {
      playerId: patchRes.data.profile.playerId,
      displayName: patchRes.data.profile.displayName,
      hasCustomName: Boolean(patchRes.data.profile.hasCustomName ?? true),
      fighter: patchRes.data.profile.fighter,
      ...(patchRes.data.profile.wardrobe ? { wardrobe: patchRes.data.profile.wardrobe } : {}),
      friendCode: patchRes.data.profile.friendCode,
      createdAt: patchRes.data.profile.createdAt,
      updatedAt: patchRes.data.profile.updatedAt,
      token: existing.token,
    };
    SocialProfileStorage.save(full);
    SocialProfileStorage.savePendingUsername(null);
    invalidateSocialCaches();
    return { ok: true, profile: full, synced: true };
  }

  // Stale/expired token on server: transparently re-register preserving chosen username
  if (patchRes.status === 401) {
    const reminted = await mintFreshProfile(
      {
        displayName: normalized,
        fighter,
        hasCustomName: true,
        ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe } : {}),
      },
      options,
    );
    if (reminted.ok) {
      invalidateSocialCaches();
      return { ok: true, profile: reminted.profile, synced: true };
    }
    SocialProfileStorage.save(existing);
    return {
      ok: false,
      error: reminted.error,
      ...(reminted.reason ? { reason: reminted.reason } : {}),
    };
  }

  // Offline: keep optimistic local update and queue sync for next online call
  if (patchRes.status === 0) {
    SocialProfileStorage.savePendingUsername(normalized);
    invalidateSocialCaches();
    return { ok: true, profile: optimistic, synced: false };
  }

  // Explicit server rejection (400 / 429 / etc.): roll back optimistic local state
  SocialProfileStorage.save(existing);
  return {
    ok: false,
    error: patchRes.error,
    ...(patchRes.reason ? { reason: patchRes.reason } : {}),
  };
}

/** Update the player's display name or fighter badge (creating a profile first if needed). */
export async function updateSocialProfile(
  displayName: string,
  fighter: string,
  options: SocialClientOptions & { wardrobe?: FrozenWardrobeSnapshot | null } = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; error: string; reason?: UsernameInvalidReason }> {
  const res = await updateSocialUsername(displayName, { ...options, fighter });
  if (!res.ok) return res;
  return { ok: true, profile: res.profile };
}

export async function fetchSocialFriends(
  options: SocialClientOptions = {},
): Promise<{ ok: true; friends: SocialFriendEntry[] } | { ok: false; error: string }> {
  const profile = await ensureSocialProfile('Orange Tabby', undefined, options);
  if (!profile) return { ok: false, error: 'Offline — showing cached friends.' };

  const res = await requestJson<{ friends: SocialFriendEntry[] }>(
    '/social/friends',
    { method: 'GET', token: profile.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  SocialProfileStorage.saveFriends(res.data.friends);
  return { ok: true, friends: res.data.friends };
}

export async function pairSocialFriend(
  friendCode: string,
  fighter: string = 'Orange Tabby',
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: PairFriendResponse } | { ok: false; error: string }> {
  const cleanCode = normalizeFriendCode(friendCode);
  if (!cleanCode) return { ok: false, error: 'Enter a valid 6-character Friend Code.' };

  const profile = await ensureSocialProfile(fighter, undefined, options);
  if (!profile) return { ok: false, error: 'Unable to connect to TrioEvo server.' };

  const res = await requestJson<PairFriendResponse>(
    '/social/friends/pair',
    {
      method: 'POST',
      token: profile.token,
      body: JSON.stringify({ friendCode: cleanCode }),
    },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };

  // Refresh cached friend list optimistically
  const cached = SocialProfileStorage.loadFriends();
  if (!cached.some(f => f.playerId === res.data.friend.playerId)) {
    SocialProfileStorage.saveFriends([res.data.friend, ...cached]);
  }
  invalidateSocialCaches();
  return { ok: true, data: res.data };
}

export async function removeSocialFriend(
  friendPlayerId: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };

  const res = await requestJson<{ removed: boolean }>(
    `/social/friends/${encodeURIComponent(friendPlayerId)}`,
    { method: 'DELETE', token: profile.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  SocialProfileStorage.saveFriends(
    SocialProfileStorage.loadFriends().filter(f => f.playerId !== friendPlayerId),
  );
  invalidateSocialCaches();
  return { ok: true };
}

export async function submitSocialRun(
  req: SubmitRunRequest,
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: SubmitRunResponse } | { ok: false; error: string }> {
  let profile = await ensureSocialProfile(req.build.fighter, undefined, options);
  if (!profile) return { ok: false, error: 'Offline — score saved locally.' };

  let res = await requestJson<SubmitRunResponse>(
    '/social/runs',
    {
      method: 'POST',
      token: profile.token,
      body: JSON.stringify(req),
    },
    options,
  );

  // Recover transparently if a stale local token returns 401
  if (!res.ok && res.status === 401) {
    const reminted = await mintFreshProfile(
      {
        displayName: profile.displayName,
        fighter: req.build.fighter || profile.fighter,
        hasCustomName: Boolean(profile.hasCustomName),
        ...(profile.wardrobe ? { wardrobe: profile.wardrobe } : {}),
      },
      options,
    );
    if (reminted.ok) {
      profile = reminted.profile;
      res = await requestJson<SubmitRunResponse>(
        '/social/runs',
        {
          method: 'POST',
          token: profile.token,
          body: JSON.stringify(req),
        },
        options,
      );
    }
  }

  if (!res.ok) return { ok: false, error: res.error };
  invalidateSocialCaches();
  return { ok: true, data: res.data };
}

export async function fetchSocialLeaderboard(
  params: {
    scope: string;
    metric: SocialMetric;
    view: SocialAudience;
    limit?: number;
  },
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: LeaderboardResponse } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  const qs = new URLSearchParams({
    scope: params.scope,
    metric: params.metric,
    view: params.view,
    ...(params.limit ? { limit: String(params.limit) } : {}),
  });
  const cacheKey = `${resolveSocialHttpBaseUrl(options.serverBaseUrl)}|${qs.toString()}|${profile?.playerId ?? ''}`;
  const res = await requestJson<LeaderboardResponse>(
    `/social/leaderboard?${qs.toString()}`,
    { method: 'GET', token: profile?.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  leaderboardCache.set(cacheKey, res.data);
  return { ok: true, data: res.data };
}

export async function fetchSocialReplay(
  replayId: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: SocialReplayResponse } | { ok: false; error: string }> {
  const clean = normalizeReplayId(replayId);
  if (!clean) return { ok: false, error: 'Invalid replay code.' };
  const cacheKey = `${resolveSocialHttpBaseUrl(options.serverBaseUrl)}|${clean}`;
  const res = await requestJson<SocialReplayResponse>(
    `/social/replay/${encodeURIComponent(clean)}`,
    { method: 'GET' },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  const data = res.data as Partial<SocialReplayResponse> | null | undefined;
  if (
    !data ||
    typeof data !== 'object' ||
    typeof data.replayId !== 'string' ||
    (data.mode !== 'adventure' && data.mode !== 'summit') ||
    typeof data.fighter !== 'string' ||
    !data.stats ||
    typeof data.stats !== 'object' ||
    !data.build ||
    typeof data.build !== 'object'
  ) {
    return { ok: false, error: 'Replay payload is unavailable or malformed.' };
  }
  const typed = data as SocialReplayResponse;
  replayCache.set(cacheKey, typed);
  return { ok: true, data: typed };
}
