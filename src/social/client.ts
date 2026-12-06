/**
 * Typed HTTP Client for the NShapes SocialHub Cloudflare Worker.
 *
 * Reuses `resolveCoopServerConfig()` so production, local wrangler dev, and
 * Playwright E2E (`?coopServer=...`) all route cleanly to the exact same Worker.
 * Every call degrades gracefully offline (never blocks or crashes gameplay).
 */
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { resolveCoopServerConfig } from '@/coop/config';
import { containsObjectionableLanguage } from './moderation';
import { SocialProfileStorage, generateDefaultDisplayName } from './profile';
import {
  normalizeFriendCode,
  normalizeReplayId,
  sanitizeDisplayName,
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

async function requestJson<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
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
      return { ok: false, status: res.status, error: msg };
    }
    return { ok: true, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : 'Unable to reach NShapes server.',
    };
  }
}

const inFlightProfileByFetch = new WeakMap<
  typeof fetch,
  Map<string, Promise<SocialProfileWithToken | null>>
>();

/** Ensure the local device has a zero-login SocialHub profile; creates one transparently if missing. */
export async function ensureSocialProfile(
  fighter: string = 'Orange Tabby',
  preferredName?: string,
  options: SocialClientOptions = {},
): Promise<SocialProfileWithToken | null> {
  const existing = SocialProfileStorage.load();
  if (existing) return existing;

  const fetchKey = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  const baseKey = resolveSocialHttpBaseUrl(options.serverBaseUrl);
  if (fetchKey) {
    const existingPending = inFlightProfileByFetch.get(fetchKey)?.get(baseKey);
    if (existingPending) return existingPending;
  }

  const run = (async (): Promise<SocialProfileWithToken | null> => {
    const displayName = sanitizeDisplayName(preferredName ?? generateDefaultDisplayName());
    const res = await requestJson<{ profile: SocialProfileWithToken; created: boolean }>(
      '/social/profile',
      {
        method: 'POST',
        body: JSON.stringify({ displayName, fighter }),
      },
      options,
    );
    if (!res.ok || !res.data.profile?.token) return null;
    SocialProfileStorage.save(res.data.profile);
    return res.data.profile;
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

/** Update the player's display name or fighter badge (creating a profile first if needed). */
export async function updateSocialProfile(
  displayName: string,
  fighter: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; error: string }> {
  const existing = SocialProfileStorage.load();
  const cleanName = sanitizeDisplayName(displayName);
  if (containsObjectionableLanguage(cleanName)) {
    return { ok: false, error: 'Please choose a family-friendly display name.' };
  }
  const res = await requestJson<{ profile: SocialProfileWithToken | SocialProfile; created: boolean }>(
    '/social/profile',
    {
      method: 'POST',
      token: existing?.token,
      body: JSON.stringify({ displayName: cleanName, fighter }),
    },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };

  const returned = res.data.profile;
  const token = 'token' in returned && returned.token ? returned.token : existing?.token;
  if (!token) return { ok: false, error: 'Missing session token.' };

  const full: SocialProfileWithToken = {
    playerId: returned.playerId,
    displayName: returned.displayName,
    fighter: returned.fighter,
    friendCode: returned.friendCode,
    createdAt: returned.createdAt,
    updatedAt: returned.updatedAt,
    token,
  };
  SocialProfileStorage.save(full);
  return { ok: true, profile: full };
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
  if (!profile) return { ok: false, error: 'Unable to connect to NShapes server.' };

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
  return { ok: true };
}

export async function submitSocialRun(
  req: SubmitRunRequest,
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: SubmitRunResponse } | { ok: false; error: string }> {
  const profile = await ensureSocialProfile(req.build.fighter, undefined, options);
  if (!profile) return { ok: false, error: 'Offline — score saved locally.' };

  const res = await requestJson<SubmitRunResponse>(
    '/social/runs',
    {
      method: 'POST',
      token: profile.token,
      body: JSON.stringify(req),
    },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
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
  const res = await requestJson<LeaderboardResponse>(
    `/social/leaderboard?${qs.toString()}`,
    { method: 'GET', token: profile?.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: res.data };
}

export async function fetchSocialReplay(
  replayId: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: SocialReplayResponse } | { ok: false; error: string }> {
  const clean = normalizeReplayId(replayId);
  if (!clean) return { ok: false, error: 'Invalid replay code.' };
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
  return { ok: true, data: data as SocialReplayResponse };
}
