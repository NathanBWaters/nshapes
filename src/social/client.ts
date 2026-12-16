/**
 * Typed HTTP Client for the TrioEvo SocialHub Cloudflare Worker.
 */
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { resolveCoopServerConfig } from '@/coop/config';
import { toFriendlyError } from '@/utils/friendlyError';
import { SocialProfileStorage, generateDefaultDisplayName } from './profile';
import {
  normalizeFriendCode, normalizeReplayId, sanitizeDisplayName, type FrozenWardrobeSnapshot,
  type LeaderboardResponse, type PairFriendResponse, type SocialAudience, type SocialFriendEntry,
  type SocialFriendRequestEntry, type SocialMetric, type SocialProfile, type SocialProfileWithToken,
  type SocialReplayResponse, type SubmitModerationReportRequest, type SubmitModerationReportResponse,
  type SubmitRunRequest, type SubmitRunResponse,
} from './protocol';
import { validateUsername, type UsernameInvalidReason } from './username';

export interface SocialClientOptions { serverBaseUrl?: string | null; fetchImpl?: typeof fetch }

export const resolveSocialHttpBaseUrl = (override?: string | null): string =>
  resolveCoopServerConfig({ explicitServerUrl: override ?? undefined }).httpBaseUrl.replace(/\/+$/, '');

export const buildReplayShareUrl = (replayId: string, serverBaseUrl?: string | null): string =>
  `${resolveSocialHttpBaseUrl(serverBaseUrl)}/r/${encodeURIComponent(normalizeReplayId(replayId) ?? replayId.trim().toUpperCase())}`;

export const buildFriendInviteUrl = (friendCode: string, appBaseUrl: string = DEFAULT_SHARE_BASE_URL): string =>
  `${appBaseUrl.replace(/\/+$/, '')}/?friend=${encodeURIComponent(normalizeFriendCode(friendCode) ?? friendCode.trim().toUpperCase())}`;

const invalidationListeners = new Set<() => void>();

export function invalidateSocialCaches(): void {
  invalidationListeners.forEach(fn => { try { fn(); } catch { /* ignore */ } });
}

export function subscribeSocialInvalidation(listener: () => void): () => void {
  invalidationListeners.add(listener);
  return () => invalidationListeners.delete(listener);
}

type JsonResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; reason?: UsernameInvalidReason };

async function requestJson<T>(
  path: string,
  init: RequestInit & { token?: string | null } = {},
  options: SocialClientOptions = {},
): Promise<JsonResult<T>> {
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') return { ok: false, status: 0, error: "Couldn't connect right now — check your internet and try again." };
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
    ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
  };
  try {
    const res = await fetcher(`${resolveSocialHttpBaseUrl(options.serverBaseUrl)}${path}`, { ...init, headers });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try { parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { parsed = {}; }
    if (!res.ok) {
      const rawErr = typeof parsed.error === 'string' ? parsed.error : `HTTP ${res.status}`;
      const error = toFriendlyError(rawErr, 'The game server is taking a quick breather — try again in a moment.');
      const reason = typeof parsed.reason === 'string' ? (parsed.reason as UsernameInvalidReason) : undefined;
      return { ok: false, status: res.status, error, ...(reason ? { reason } : {}) };
    }
    return { ok: true, data: parsed as T };
  } catch (err) {
    return { ok: false, status: 0, error: toFriendlyError(err, "Couldn't reach the server. Check your internet and try again.") };
  }
}

const toProfileWithToken = (p: SocialProfile, token: string, defaultCustom?: boolean): SocialProfileWithToken => ({
  playerId: p.playerId, displayName: p.displayName, hasCustomName: Boolean(p.hasCustomName ?? defaultCustom),
  fighter: p.fighter, ...(p.wardrobe ? { wardrobe: p.wardrobe } : {}),
  friendCode: p.friendCode, createdAt: p.createdAt, updatedAt: p.updatedAt, token,
});

const errOut = (res: { error: string; reason?: UsernameInvalidReason }) =>
  ({ ok: false as const, error: res.error, ...(res.reason ? { reason: res.reason } : {}) });

const inFlightProfileByFetch = new WeakMap<typeof fetch, Map<string, Promise<SocialProfileWithToken | null>>>();

async function mintFreshProfile(
  params: { displayName: string; fighter: string; hasCustomName: boolean; wardrobe?: FrozenWardrobeSnapshot | null },
  options: SocialClientOptions = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; status: number; error: string; reason?: UsernameInvalidReason }> {
  const res = await requestJson<{ profile: SocialProfileWithToken; created: boolean }>('/social/profile', { method: 'POST', body: JSON.stringify(params) }, options);
  if (!res.ok) return res;
  if (!res.data.profile?.token) return { ok: false, status: 500, error: "Couldn't finish setting up your profile — please try again." };
  const saved: SocialProfileWithToken = { ...res.data.profile, hasCustomName: Boolean(res.data.profile.hasCustomName ?? params.hasCustomName) };
  SocialProfileStorage.save(saved);
  SocialProfileStorage.savePendingUsername(null);
  return { ok: true, profile: saved };
}

export async function ensureSocialProfile(
  fighter: string = 'Orange Tabby', preferredName?: string, options: SocialClientOptions = {},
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
  const inFlight = fetchKey ? inFlightProfileByFetch.get(fetchKey)?.get(baseKey) : undefined;
  if (inFlight) return inFlight;

  const run = (async () => {
    const pending = SocialProfileStorage.loadPendingUsername();
    const minted = await mintFreshProfile(
      { displayName: pending ?? sanitizeDisplayName(preferredName ?? generateDefaultDisplayName()), fighter, hasCustomName: Boolean(pending) },
      options,
    );
    return minted.ok ? minted.profile : null;
  })();

  if (fetchKey) {
    let byBase = inFlightProfileByFetch.get(fetchKey);
    if (!byBase) inFlightProfileByFetch.set(fetchKey, (byBase = new Map()));
    byBase.set(baseKey, run);
    run.finally(() => { if (byBase?.get(baseKey) === run) byBase.delete(baseKey); });
  }
  return run;
}

export async function fetchSocialProfile(
  options: SocialClientOptions = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; status: number; error: string }> {
  const existing = SocialProfileStorage.load();
  if (!existing) return { ok: false, status: 401, error: 'No local profile found.' };
  const res = await requestJson<{ profile: SocialProfile }>('/social/profile', { method: 'GET', token: existing.token }, options);
  if (!res.ok) return { ok: false, status: res.status, error: res.error };
  const full = toProfileWithToken(res.data.profile, existing.token);
  SocialProfileStorage.save(full);
  return { ok: true, profile: full };
}

export type UpdateUsernameResult =
  | { ok: true; profile: SocialProfileWithToken; synced: boolean }
  | { ok: false; error: string; reason?: UsernameInvalidReason; authExpired?: boolean };

export async function updateSocialUsername(
  rawName: string,
  options: SocialClientOptions & { fighter?: string; wardrobe?: FrozenWardrobeSnapshot | null } = {},
): Promise<UpdateUsernameResult> {
  const validation = validateUsername(rawName);
  if (!validation.ok) return { ok: false, error: validation.message, reason: validation.reason };

  const normalized = validation.normalized;
  const existing = SocialProfileStorage.load();
  const fighter = options.fighter ?? existing?.fighter ?? 'Orange Tabby';
  const mintPayload = { displayName: normalized, fighter, hasCustomName: true, ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe } : {}) };

  if (!existing) {
    const minted = await mintFreshProfile(mintPayload, options);
    if (!minted.ok) {
      if (minted.status === 0) SocialProfileStorage.savePendingUsername(normalized);
      return errOut(minted);
    }
    invalidateSocialCaches();
    return { ok: true, profile: minted.profile, synced: true };
  }

  const optimistic: SocialProfileWithToken = {
    ...existing, displayName: normalized, hasCustomName: true, fighter,
    ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe || undefined } : {}),
    updatedAt: Date.now(),
  };
  SocialProfileStorage.save(optimistic);

  const patchRes = await requestJson<{ profile: SocialProfile }>(
    '/social/profile',
    {
      method: 'PATCH', token: existing.token,
      body: JSON.stringify({
        displayName: normalized,
        ...(options.fighter ? { fighter: options.fighter } : {}),
        ...(options.wardrobe !== undefined ? { wardrobe: options.wardrobe } : {}),
      }),
    },
    options,
  );

  if (patchRes.ok) {
    const full = toProfileWithToken(patchRes.data.profile, existing.token, true);
    SocialProfileStorage.save(full);
    SocialProfileStorage.savePendingUsername(null);
    invalidateSocialCaches();
    return { ok: true, profile: full, synced: true };
  }
  if (patchRes.status === 401) {
    // Never silently wipe/replace the player's local profile or token on 401 (a transient server
    // glitch or auth mismatch would permanently orphan their friend list and leaderboard ownership).
    SocialProfileStorage.save(existing);
    return {
      ok: false,
      authExpired: true,
      error: 'Your social session could not be verified — your profile was kept safe locally. Please try again later.',
    };
  }
  if (patchRes.status === 0) {
    SocialProfileStorage.savePendingUsername(normalized);
    invalidateSocialCaches();
    return { ok: true, profile: optimistic, synced: false };
  }
  SocialProfileStorage.save(existing);
  return errOut(patchRes);
}

export async function updateSocialProfile(
  displayName: string, fighter: string,
  options: SocialClientOptions & { wardrobe?: FrozenWardrobeSnapshot | null } = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; error: string; reason?: UsernameInvalidReason }> {
  const res = await updateSocialUsername(displayName, { ...options, fighter });
  return res.ok ? { ok: true, profile: res.profile } : res;
}

export async function fetchSocialFriends(
  options: SocialClientOptions = {},
): Promise<{ ok: true; friends: SocialFriendEntry[] } | { ok: false; error: string }> {
  const profile = await ensureSocialProfile('Orange Tabby', undefined, options);
  if (!profile) return { ok: false, error: 'Offline — showing cached friends.' };
  const res = await requestJson<{ friends: SocialFriendEntry[] }>('/social/friends', { method: 'GET', token: profile.token }, options);
  if (!res.ok) return { ok: false, error: res.error };
  SocialProfileStorage.saveFriends(res.data.friends);
  return { ok: true, friends: res.data.friends };
}

/** Explicit user-confirmed profile reset/reconnect (only call after user explicitly confirms). */
export async function reconnectSocialProfile(
  fighter: string = 'Orange Tabby',
  preferredName?: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true; profile: SocialProfileWithToken } | { ok: false; error: string; reason?: UsernameInvalidReason }> {
  const existing = SocialProfileStorage.load();
  const displayName = sanitizeDisplayName(preferredName ?? existing?.displayName ?? generateDefaultDisplayName());
  const minted = await mintFreshProfile(
    {
      displayName,
      fighter: fighter || existing?.fighter || 'Orange Tabby',
      hasCustomName: Boolean(existing?.hasCustomName || preferredName),
      ...(existing?.wardrobe ? { wardrobe: existing.wardrobe } : {}),
    },
    options,
  );
  if (!minted.ok) return errOut(minted);
  invalidateSocialCaches();
  return { ok: true, profile: minted.profile };
}

export async function pairSocialFriend(
  friendCode: string, fighter: string = 'Orange Tabby', options: SocialClientOptions = {},
): Promise<{ ok: true; data: PairFriendResponse } | { ok: false; error: string }> {
  const cleanCode = normalizeFriendCode(friendCode);
  if (!cleanCode) return { ok: false, error: 'Enter a valid 6-character Friend Code.' };
  const profile = await ensureSocialProfile(fighter, undefined, options);
  if (!profile) return { ok: false, error: 'Unable to connect to TrioEvo server.' };
  const res = await requestJson<PairFriendResponse>('/social/friends/pair', { method: 'POST', token: profile.token, body: JSON.stringify({ friendCode: cleanCode }) }, options);
  if (!res.ok) return { ok: false, error: res.error };
  if (!res.data.pending && res.data.friend) {
    const cached = SocialProfileStorage.loadFriends();
    if (!cached.some(f => f.playerId === res.data.friend.playerId)) SocialProfileStorage.saveFriends([res.data.friend, ...cached]);
  }
  invalidateSocialCaches();
  return { ok: true, data: res.data };
}

export async function fetchSocialFriendRequests(
  options: SocialClientOptions = {},
): Promise<{ ok: true; incoming: SocialFriendRequestEntry[]; outgoing: SocialFriendRequestEntry[] } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };
  const res = await requestJson<{ incoming: SocialFriendRequestEntry[]; outgoing: SocialFriendRequestEntry[] }>(
    '/social/friends/requests',
    { method: 'GET', token: profile.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, incoming: res.data.incoming ?? [], outgoing: res.data.outgoing ?? [] };
}

export async function respondSocialFriendRequest(
  playerId: string,
  accept: boolean,
  options: SocialClientOptions = {},
): Promise<{ ok: true; accepted: boolean; friend?: SocialFriendEntry } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };
  const res = await requestJson<{ accepted: boolean; friend?: SocialFriendEntry }>(
    '/social/friends/requests/respond',
    { method: 'POST', token: profile.token, body: JSON.stringify({ playerId, accept }) },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  if (res.data.accepted && res.data.friend) {
    const cached = SocialProfileStorage.loadFriends();
    if (!cached.some(f => f.playerId === res.data.friend!.playerId)) {
      SocialProfileStorage.saveFriends([res.data.friend, ...cached]);
    }
  }
  invalidateSocialCaches();
  return { ok: true, accepted: Boolean(res.data.accepted), ...(res.data.friend ? { friend: res.data.friend } : {}) };
}

export async function blockSocialPlayer(
  playerId: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };
  const res = await requestJson<{ blocked: boolean }>(
    '/social/blocks',
    { method: 'POST', token: profile.token, body: JSON.stringify({ playerId }) },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  SocialProfileStorage.saveFriends(SocialProfileStorage.loadFriends().filter(f => f.playerId !== playerId));
  invalidateSocialCaches();
  return { ok: true };
}

export async function unblockSocialPlayer(
  playerId: string,
  options: SocialClientOptions = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };
  const res = await requestJson<{ unblocked: boolean }>(
    `/social/blocks/${encodeURIComponent(playerId)}`,
    { method: 'DELETE', token: profile.token },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  invalidateSocialCaches();
  return { ok: true };
}

export async function submitSocialModerationReport(
  req: SubmitModerationReportRequest,
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: SubmitModerationReportResponse } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  const res = await requestJson<SubmitModerationReportResponse>(
    '/social/report',
    { method: 'POST', token: profile?.token ?? null, body: JSON.stringify(req) },
    options,
  );
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: res.data };
}

export async function removeSocialFriend(
  friendPlayerId: string, options: SocialClientOptions = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  if (!profile) return { ok: false, error: 'No social profile found.' };
  const res = await requestJson<{ removed: boolean }>(`/social/friends/${encodeURIComponent(friendPlayerId)}`, { method: 'DELETE', token: profile.token }, options);
  if (!res.ok) return { ok: false, error: res.error };
  SocialProfileStorage.saveFriends(SocialProfileStorage.loadFriends().filter(f => f.playerId !== friendPlayerId));
  invalidateSocialCaches();
  return { ok: true };
}

export async function submitSocialRun(
  req: SubmitRunRequest, options: SocialClientOptions = {},
): Promise<{ ok: true; data: SubmitRunResponse } | { ok: false; error: string; authExpired?: boolean }> {
  const profile = await ensureSocialProfile(req.build.fighter, undefined, options);
  if (!profile) return { ok: false, error: 'Offline — score saved locally.' };
  const res = await requestJson<SubmitRunResponse>('/social/runs', { method: 'POST', token: profile.token, body: JSON.stringify(req) }, options);
  if (!res.ok) {
    if (res.status === 401) {
      // Never silently overwrite the player's local profile/token on 401.
      return {
        ok: false,
        authExpired: true,
        error: 'Your social session could not be verified — score saved locally.',
      };
    }
    return { ok: false, error: res.error };
  }
  invalidateSocialCaches();
  return { ok: true, data: res.data };
}

export async function fetchSocialLeaderboard(
  params: { scope: string; metric: SocialMetric; view: SocialAudience; limit?: number; era?: string },
  options: SocialClientOptions = {},
): Promise<{ ok: true; data: LeaderboardResponse } | { ok: false; error: string }> {
  const profile = SocialProfileStorage.load();
  const qs = new URLSearchParams({
    scope: params.scope,
    metric: params.metric,
    view: params.view,
    ...(params.limit ? { limit: String(params.limit) } : {}),
    ...(params.era ? { era: params.era } : {}),
  });
  const res = await requestJson<LeaderboardResponse>(`/social/leaderboard?${qs.toString()}`, { method: 'GET', token: profile?.token }, options);
  if (!res.ok) return { ok: false, error: res.error };
  return { ok: true, data: res.data };
}

export async function fetchSocialReplay(
  replayId: string, options: SocialClientOptions = {},
): Promise<{ ok: true; data: SocialReplayResponse } | { ok: false; error: string }> {
  const clean = normalizeReplayId(replayId);
  if (!clean) return { ok: false, error: "That replay code doesn't look right — double-check it and try again." };
  const res = await requestJson<SocialReplayResponse>(`/social/replay/${encodeURIComponent(clean)}`, { method: 'GET' }, options);
  if (!res.ok) return { ok: false, error: res.error };
  const d = res.data as Partial<SocialReplayResponse> | null | undefined;
  if (!d || typeof d !== 'object' || typeof d.replayId !== 'string' || (d.mode !== 'adventure' && d.mode !== 'summit') || typeof d.fighter !== 'string' || !d.stats || typeof d.stats !== 'object' || !d.build || typeof d.build !== 'object') {
    return { ok: false, error: "This replay couldn't be loaded — it may be incomplete or expired." };
  }
  return { ok: true, data: d as SocialReplayResponse };
}
