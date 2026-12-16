/**
 * HTTP Client for Item Feedback backed by the SocialHub Cloudflare Worker.
 * Strictly requires authenticated SocialProfile Bearer auth (no unauthenticated `playerCode` query auth).
 */
import { ensureSocialProfile, resolveSocialHttpBaseUrl, type SocialClientOptions } from '@/social/client';
import { SocialProfileStorage } from '@/social/profile';
import type { FeedbackTargetType, ItemFeedbackEntry, ListMyFeedbackResponse, SubmitItemFeedbackRequest } from './protocol';

async function resolveBearerToken(opts?: SocialClientOptions): Promise<string | null> {
  const cached = SocialProfileStorage.load();
  if (cached?.token) return cached.token;
  try {
    const minted = await ensureSocialProfile(undefined, undefined, opts);
    if (minted?.token) return minted.token;
  } catch { /* offline */ }
  return null;
}

async function feedbackFetch(
  path: string,
  req: { method?: string; jsonBody?: unknown },
  opts?: SocialClientOptions,
): Promise<Response | null> {
  const fetchFn = opts?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null);
  if (!fetchFn) return null;
  const token = await resolveBearerToken(opts);
  if (!token) return null;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (req.jsonBody !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const res = await fetchFn(`${resolveSocialHttpBaseUrl(opts?.serverBaseUrl)}${path}`, {
      ...(req.method ? { method: req.method } : {}),
      headers,
      ...(req.jsonBody !== undefined ? { body: JSON.stringify(req.jsonBody) } : {}),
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
    await feedbackFetch('/feedback', { method: 'POST', jsonBody: payload }, opts),
  );
  return data?.entry ? { entry: data.entry, created: Boolean(data.created) } : null;
}

export async function fetchMyFeedbackRemote(opts?: SocialClientOptions): Promise<ListMyFeedbackResponse | null> {
  const data = await readJson<ListMyFeedbackResponse>(await feedbackFetch('/feedback/mine', {}, opts));
  return data && Array.isArray(data.entries) ? data : null;
}

export async function deleteMyFeedbackRemote(
  targetType: FeedbackTargetType, targetId: string, opts?: SocialClientOptions,
): Promise<boolean> {
  const path = `/feedback/${encodeURIComponent(targetType)}/${encodeURIComponent(targetId)}`;
  return Boolean(await feedbackFetch(path, { method: 'DELETE' }, opts));
}
