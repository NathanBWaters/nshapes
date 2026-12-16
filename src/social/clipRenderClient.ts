/**
 * Client for TrioEvo Server-Side 60 FPS Clip Renderer (Cloudflare Containers / Local Mac).
 */
import { Platform } from 'react-native';
import { toFriendlyError } from '@/utils/friendlyError';
import { ensureSocialProfile } from './client';
import type { ClipRenderRequest } from './clipRenderProtocol';
import { canDeliverVideoOnPlatform, isAbortError, readResponseErrorMessage, resolveRendererEndpoint } from './delivery';
import { SocialProfileStorage } from './profile';
import { deliverVideoBlob, type HighlightVideoResult } from './videoCapture';

export interface ServerClipRenderOptions {
  rendererUrl?: string | null; serverBaseUrl?: string | null; authToken?: string | null; fileBaseName?: string;
  skipDelivery?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch;
}

export interface ServerClipRenderResult extends HighlightVideoResult {
  width?: number; height?: number; fps?: number; renderMs?: number; cacheStatus?: string | null;
}

const normalizeEndpoint = (raw: string): string => {
  const trimmed = raw.trim().replace(/\/+$/, '');
  return trimmed.endsWith('/render') || trimmed.endsWith('/social/clips/render') ? trimmed : `${trimmed}/render`;
};

export const resolveClipRenderEndpoint = (options?: { rendererUrl?: string | null; serverBaseUrl?: string | null }): string =>
  resolveRendererEndpoint({
    rendererUrl: options?.rendererUrl, serverBaseUrl: options?.serverBaseUrl,
    queryParams: ['clipRenderer'], envKeys: ['EXPO_PUBLIC_CLIP_RENDER_URL'],
    normalize: normalizeEndpoint, defaultPath: '/social/clips/render',
  });

function detectLocalAppOrigin(): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) return undefined;
  const { hostname, origin } = window.location;
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' ? origin : undefined;
}

const clipFail = (message: string, channel: 'failed' | 'cancelled' | 'unsupported' = 'failed'): ServerClipRenderResult =>
  ({ ok: false, supported: channel !== 'unsupported', channel, message });

export async function renderAndDeliverServerClip(
  request: ClipRenderRequest, options: ServerClipRenderOptions = {},
): Promise<ServerClipRenderResult> {
  if (!options.skipDelivery && !canDeliverVideoOnPlatform()) {
    return clipFail('60 FPS video download is available on Web — tap Share Link to share this replay from mobile.', 'unsupported');
  }
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') return clipFail('Video export needs an internet connection on this device.', 'unsupported');

  const localOrigin = request.appBaseUrl ?? detectLocalAppOrigin();
  const payload: ClipRenderRequest = { ...request, format: request.format ?? 'vertical', fps: request.fps ?? 60, ...(localOrigin ? { appBaseUrl: localOrigin } : {}) };

  let token = options.authToken?.trim() || SocialProfileStorage.load()?.token || null;
  if (!token && !options.fetchImpl) {
    const ensured = await ensureSocialProfile(request.build?.fighter, undefined, { serverBaseUrl: options.serverBaseUrl }).catch(() => null);
    token = ensured?.token ?? null;
  }

  let res: Response;
  try {
    res = await fetcher(resolveClipRenderEndpoint(options), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (err) {
    if (isAbortError(err)) return clipFail('Clip render cancelled.', 'cancelled');
    return clipFail(toFriendlyError(err, "Couldn't reach the video maker. Check your internet and try again."));
  }

  if (!res.ok) {
    const fallback =
      res.status === 404 || res.status === 502 || res.status === 503
        ? 'Video clip maker is temporarily unavailable — try Share Link instead.'
        : "Couldn't finish making your clip — please try again.";
    return clipFail(await readResponseErrorMessage(res, fallback, { maxLen: 160 }));
  }
  const blob = await res.blob();
  if (!blob || blob.size === 0) return clipFail("That clip came back empty — please try again.");

  const mimeType = res.headers.get('Content-Type') || 'video/mp4';
  const fps = Number(res.headers.get('X-Clip-Fps')) || 60;
  const width = Number(res.headers.get('X-Clip-Width')) || undefined;
  const height = Number(res.headers.get('X-Clip-Height')) || undefined;
  const durationMs = Number(res.headers.get('X-Clip-Duration-Ms')) || 0;
  const renderMs = Number(res.headers.get('X-Clip-Render-Ms')) || undefined;
  const cacheStatus = res.headers.get('X-Clip-Cache');
  const framesCaptured = durationMs > 0 ? Math.round((durationMs / 1000) * fps) : fps * 10;
  const fileBaseName = options.fileBaseName ?? `trioevo-highlight-${request.replayId ?? request.build?.levelId ?? request.mode ?? 'clip'}`;
  const meta = { width, height, fps, renderMs, cacheStatus };

  if (options.skipDelivery) {
    return {
      ok: true, supported: true, mimeType, channel: 'download', framesCaptured, blob, ...meta,
      message: `Rendered 60 FPS clip (${width ?? 720}×${height ?? 1280})!`,
    };
  }
  return { ...(await deliverVideoBlob(blob, mimeType, fileBaseName, framesCaptured)), ...meta };
}
