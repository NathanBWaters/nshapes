/**
 * Typed HTTP Client for the TrioEvo SocialHub Cloudflare Worker.
 */
import { resolveCoopServerConfig } from '@/coop/config';
import { toFriendlyError } from '@/utils/friendlyError';
import { SocialProfileStorage, generateDefaultDisplayName } from './profile';
import { sanitizeDisplayName, type FrozenWardrobeSnapshot, type SocialProfile, type SocialProfileWithToken } from './protocol';
import { validateUsername, type UsernameInvalidReason } from './username';

export interface SocialClientOptions { serverBaseUrl?: string | null; fetchImpl?: typeof fetch }

export const resolveSocialHttpBaseUrl = (override?: string | null): string =>
  resolveCoopServerConfig({ explicitServerUrl: override ?? undefined }).httpBaseUrl.replace(/\/+$/, '');

const invalidationListeners = new Set<() => void>();

export function invalidateSocialCaches(): void {
  invalidationListeners.forEach(fn => { try { fn(); } catch { /* ignore */ } });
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
