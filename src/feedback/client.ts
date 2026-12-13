/**
 * HTTP Client for Item Feedback backed by the SocialHub Cloudflare Worker.
 * Uses SocialProfile bearer auth when available and falls back to `playerCode()`.
 */
import { playerCode } from '@/analytics/posthog';
import { ensureSocialProfile, resolveSocialHttpBaseUrl, type SocialClientOptions } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import type { FeedbackTargetType, ItemFeedbackEntry, ListMyFeedbackResponse, SubmitItemFeedbackRequest } from './protocol';

async function resolveAuthContext(opts?: SocialClientOptions): Promise<{ token: string | null; code: string }> {
  const code = playerCode();
  const cached = SocialProfileStorage.load();
  if (cached?.token) return { token: cached.token, code };
  try {
    const minted = await ensureSocialProfile(undefined, undefined, opts);
    if (minted?.token) return { token: minted.token, code };
  } catch { /* fallback to playerCode */ }
  return { token: null, code };
}

async function feedbackFetch(
  path: string,
  req: { method?: string; jsonBody?: (code: string) => unknown; queryCode?: boolean },
  opts?: SocialClientOptions,
): Promise<Response | null> {
  const fetchFn = opts?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;
  const { token, code } = await resolveAuthContext(opts);
  const headers: Record<string, string> = {};
  if (req.jsonBody) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const qs = req.queryCode && code ? `?playerCode=${encodeURIComponent(code)}` : '';
  try {
    const res = await fetchFn(`${resolveSocialHttpBaseUrl(opts?.serverBaseUrl)}${path}${qs}`, {
      ...(req.method ? { method: req.method } : {}),
      headers,
      ...(req.jsonBody ? { body: JSON.stringify(req.jsonBody(code)) } : {}),
    });
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

async function readJson<T>(res: Response | null): Promise<T | null> {
  if (!res) return null;
  try { return (await res.json()) as T; } catch { return null; }
}

export async function submitItemFeedbackRemote(
  payload: SubmitItemFeedbackRequest, opts?: SocialClientOptions,
): Promise<{ entry: ItemFeedbackEntry; created: boolean } | null> {
  const data = await readJson<{ entry?: ItemFeedbackEntry; created?: boolean }>(
    await feedbackFetch('/feedback', { method: 'POST', jsonBody: code => ({ ...payload, playerCode: payload.playerCode || code }) }, opts),
  );
  return data?.entry ? { entry: data.entry, created: Boolean(data.created) } : null;
}

export async function fetchMyFeedbackRemote(opts?: SocialClientOptions): Promise<ListMyFeedbackResponse | null> {
  const data = await readJson<ListMyFeedbackResponse>(await feedbackFetch('/feedback/mine', { queryCode: true }, opts));
  return data && Array.isArray(data.entries) ? data : null;
}

export async function deleteMyFeedbackRemote(
  targetType: FeedbackTargetType, targetId: string, opts?: SocialClientOptions,
): Promise<boolean> {
  const path = `/feedback/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`;
  return Boolean(await feedbackFetch(path, { method: 'DELETE', queryCode: true }, opts));
}
