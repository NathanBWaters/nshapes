/**
 * Client for NShapes Server-Side 60 FPS Clip Renderer (Cloudflare Containers / Local Mac).
 *
 * Resolution priority for the render endpoint:
 *  1. Explicit `rendererUrl` option (tests / dev)
 *  2. Browser query param `?clipRenderer=http://localhost:8788` (Mac local & E2E)
 *  3. `EXPO_PUBLIC_CLIP_RENDER_URL` env var
 *  4. Default: `${resolveSocialHttpBaseUrl(serverBaseUrl)}/social/clips/render`
 *     (the existing Cloudflare Worker, which caches MP4s at the Edge and routes
 *      to the Cloudflare Container or configured Mac Tunnel)
 */
import { Platform } from 'react-native';
import { resolveSocialHttpBaseUrl } from './client';
import type { ClipRenderRequest } from './clipRenderProtocol';
import { deliverVideoBlob, type HighlightVideoResult } from './videoCapture';

export interface ServerClipRenderOptions {
  /** Optional explicit clip renderer base URL (e.g. `http://localhost:8788` on Mac). */
  rendererUrl?: string | null;
  /** Optional override for the SocialHub Worker base URL. */
  serverBaseUrl?: string | null;
  /** Output filename base (without `.mp4`). */
  fileBaseName?: string;
  /** Skip browser share/download delivery (useful in automated tests). */
  skipDelivery?: boolean;
  /** AbortSignal for cancellation when the modal closes mid-render. */
  signal?: AbortSignal;
  /** Optional custom fetch implementation (unit tests). */
  fetchImpl?: typeof fetch;
}

export interface ServerClipRenderResult extends HighlightVideoResult {
  width?: number;
  height?: number;
  fps?: number;
  renderMs?: number;
  cacheStatus?: string | null;
}

function normalizeEndpoint(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/render') || trimmed.endsWith('/social/clips/render')) {
    return trimmed;
  }
  return `${trimmed}/render`;
}

/** Resolve the active 60 FPS clip render endpoint URL. */
export function resolveClipRenderEndpoint(options?: {
  rendererUrl?: string | null;
  serverBaseUrl?: string | null;
}): string {
  if (options?.rendererUrl && options.rendererUrl.trim()) {
    return normalizeEndpoint(options.rendererUrl);
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get('clipRenderer')?.trim();
      if (fromQuery) return normalizeEndpoint(fromQuery);
    } catch {
      // ignore malformed query
    }
  }
  const fromEnv =
    typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_CLIP_RENDER_URL?.trim() : undefined;
  if (fromEnv) {
    return normalizeEndpoint(fromEnv);
  }
  const base = resolveSocialHttpBaseUrl(options?.serverBaseUrl);
  return `${base}/social/clips/render`;
}

/** Detect local dev origin when running on `localhost` so the Mac renderer renders the live local build. */
function detectLocalAppOrigin(): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) {
    return undefined;
  }
  const { hostname, origin } = window.location;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return origin;
  }
  return undefined;
}

/**
 * Request a locked 60.000 FPS H.264 + AAC MP4 clip from the Cloudflare Container
 * (or local Mac renderer) and deliver it via Web Share API or direct `.mp4` download.
 */
export async function renderAndDeliverServerClip(
  request: ClipRenderRequest,
  options: ServerClipRenderOptions = {},
): Promise<ServerClipRenderResult> {
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    return {
      ok: false,
      supported: false,
      channel: 'unsupported',
      message: 'Network fetch unavailable for server clip rendering.',
    };
  }

  const endpoint = resolveClipRenderEndpoint({
    rendererUrl: options.rendererUrl,
    serverBaseUrl: options.serverBaseUrl,
  });

  const localOrigin = request.appBaseUrl ?? detectLocalAppOrigin();
  const payload: ClipRenderRequest = {
    ...request,
    format: request.format ?? 'vertical',
    fps: request.fps ?? 60,
    ...(localOrigin ? { appBaseUrl: localOrigin } : {}),
  };

  let res: Response;
  try {
    res = await fetcher(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        supported: true,
        channel: 'cancelled',
        message: 'Clip render cancelled.',
      };
    }
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message:
        err instanceof Error
          ? `Could not reach 60 FPS clip renderer: ${err.message}`
          : 'Could not reach 60 FPS clip renderer.',
    };
  }

  if (!res.ok) {
    let errDetail = `Clip render failed (${res.status})`;
    try {
      const txt = await res.text();
      if (txt) {
        try {
          const parsed = JSON.parse(txt) as { error?: string };
          if (parsed.error) errDetail = parsed.error;
        } catch {
          errDetail = txt.slice(0, 160);
        }
      }
    } catch {
      // ignore body read error
    }
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message: errDetail,
    };
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    return {
      ok: false,
      supported: true,
      channel: 'failed',
      message: 'Server returned an empty clip.',
    };
  }

  const mimeType = res.headers.get('Content-Type') || 'video/mp4';
  const fps = Number(res.headers.get('X-Clip-Fps')) || 60;
  const width = Number(res.headers.get('X-Clip-Width')) || undefined;
  const height = Number(res.headers.get('X-Clip-Height')) || undefined;
  const durationMs = Number(res.headers.get('X-Clip-Duration-Ms')) || 0;
  const renderMs = Number(res.headers.get('X-Clip-Render-Ms')) || undefined;
  const cacheStatus = res.headers.get('X-Clip-Cache');
  const framesCaptured = durationMs > 0 ? Math.round((durationMs / 1000) * fps) : fps * 10;
  const fileBaseName =
    options.fileBaseName ??
    `nshapes-highlight-${request.replayId ?? request.build?.levelId ?? request.mode ?? 'clip'}`;

  if (options.skipDelivery) {
    return {
      ok: true,
      supported: true,
      mimeType,
      channel: 'download',
      framesCaptured,
      blob,
      width,
      height,
      fps,
      renderMs,
      cacheStatus,
      message: `Rendered 60 FPS clip (${width ?? 720}×${height ?? 1280})!`,
    };
  }

  const delivered = await deliverVideoBlob(blob, mimeType, fileBaseName, framesCaptured);
  return {
    ...delivered,
    width,
    height,
    fps,
    renderMs,
    cacheStatus,
  };
}
