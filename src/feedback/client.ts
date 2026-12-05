/**
 * HTTP Client for Item Feedback backed by the existing SocialHub Cloudflare Worker.
 *
 * Uses zero-login SocialProfile bearer auth when available and seamlessly falls
 * back to the device's `playerCode()` so anyone can submit & sync feedback even
 * before opening leaderboards or social features.
 */
import { playerCode } from '@/analytics/posthog';
import { ensureSocialProfile, resolveSocialHttpBaseUrl, type SocialClientOptions } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import type {
  FeedbackTargetType,
  ItemFeedbackEntry,
  ListMyFeedbackResponse,
  SubmitItemFeedbackRequest,
} from './protocol';

function getFetch(opts?: SocialClientOptions): typeof fetch | null {
  if (opts?.fetchImpl) return opts.fetchImpl;
  return typeof fetch === 'function' ? fetch : null;
}

async function resolveAuthContext(opts?: SocialClientOptions): Promise<{
  token: string | null;
  code: string;
}> {
  const code = playerCode();
  const cached = SocialProfileStorage.load();
  if (cached?.token) {
    return { token: cached.token, code };
  }
  try {
    const minted = await ensureSocialProfile(undefined, undefined, opts);
    if (minted?.token) {
      return { token: minted.token, code };
    }
  } catch {
    // Graceful fallback to playerCode when offline or Worker unreachable
  }
  return { token: null, code };
}

export async function submitItemFeedbackRemote(
  payload: SubmitItemFeedbackRequest,
  opts?: SocialClientOptions,
): Promise<{ entry: ItemFeedbackEntry; created: boolean } | null> {
  const fetchFn = getFetch(opts);
  if (!fetchFn) return null;

  const { token, code } = await resolveAuthContext(opts);
  const baseUrl = resolveSocialHttpBaseUrl(opts?.serverBaseUrl);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetchFn(`${baseUrl}/feedback`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        playerCode: payload.playerCode || code,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { entry?: ItemFeedbackEntry; created?: boolean };
    if (!data?.entry) return null;
    return { entry: data.entry, created: Boolean(data.created) };
  } catch {
    return null;
  }
}

export async function fetchMyFeedbackRemote(
  opts?: SocialClientOptions,
): Promise<ListMyFeedbackResponse | null> {
  const fetchFn = getFetch(opts);
  if (!fetchFn) return null;

  const { token, code } = await resolveAuthContext(opts);
  const baseUrl = resolveSocialHttpBaseUrl(opts?.serverBaseUrl);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const qs = code ? `?playerCode=${encodeURIComponent(code)}` : '';
  try {
    const res = await fetchFn(`${baseUrl}/feedback/mine${qs}`, { headers });
    if (!res.ok) return null;
    const data = (await res.json()) as ListMyFeedbackResponse;
    if (!data || !Array.isArray(data.entries)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function deleteMyFeedbackRemote(
  targetType: FeedbackTargetType,
  targetId: string,
  opts?: SocialClientOptions,
): Promise<boolean> {
  const fetchFn = getFetch(opts);
  if (!fetchFn) return false;

  const { token, code } = await resolveAuthContext(opts);
  const baseUrl = resolveSocialHttpBaseUrl(opts?.serverBaseUrl);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const qs = code ? `?playerCode=${encodeURIComponent(code)}` : '';

  try {
    const res = await fetchFn(
      `${baseUrl}/feedback/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}${qs}`,
      { method: 'DELETE', headers },
    );
    return res.ok;
  } catch {
    return false;
  }
}
