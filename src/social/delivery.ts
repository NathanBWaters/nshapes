/**
 * Shared client delivery & HTTP renderer helpers for Social sharing and video export.
 */
import { Platform, Share } from 'react-native';
import { isTrustedCoopServerOrigin } from '@/coop/config';
import { copyToClipboard } from '@/utils/clipboard';
import { toFriendlyError } from '@/utils/friendlyError';
import { resolveSocialHttpBaseUrl } from './client';

/** Whether the current platform can actually save or share a rendered MP4 Blob locally. */
export function canDeliverVideoOnPlatform(): boolean {
  if (Platform.OS !== 'web') return false;
  const canDownload = typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return canDownload || canWebShare;
}

export const isTrustedRendererOrigin = (rawUrl: string, allowDevLocal?: boolean): boolean =>
  isTrustedCoopServerOrigin(rawUrl, allowDevLocal);

export const isAbortError = (err: unknown): boolean =>
  Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');

export function makeAbortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

export function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (typeof FileReader === 'undefined') return Promise.resolve(null);
  return new Promise<string | null>(resolve => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export async function tryWebShare(opts: {
  title: string;
  text: string;
  url?: string;
  file?: File;
}): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  if (!nav || typeof nav.share !== 'function') return 'unavailable';
  try {
    if (opts.file) {
      if (typeof nav.canShare !== 'function' || !nav.canShare({ files: [opts.file] })) return 'unavailable';
      await nav.share({ title: opts.title, text: opts.text, ...(opts.url ? { url: opts.url } : {}), files: [opts.file] });
      return 'shared';
    }
    await nav.share({ title: opts.title, text: opts.text, ...(opts.url ? { url: opts.url } : {}) });
    return 'shared';
  } catch (err) {
    return isAbortError(err) ? 'cancelled' : 'unavailable';
  }
}

export function downloadBlobWeb(blob: Blob, fileName: string, revokeDelayMs = 1000): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return false;
  try {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    Object.assign(anchor, { href: url, download: fileName, rel: 'noopener' });
    anchor.style.display = 'none';
    document.body?.appendChild(anchor);
    anchor.click();
    const timer = setTimeout(() => {
      try {
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
        else anchor.remove?.();
      } catch { /* ignore */ }
      try { URL.revokeObjectURL(url); } catch { /* ignore */ }
    }, revokeDelayMs);
    (timer as { unref?: () => void })?.unref?.();
    return true;
  } catch {
    return false;
  }
}

export async function shareNativeOrCopy(opts: {
  title: string;
  text: string;
  url?: string;
  sharedMsg: string;
  cancelledMsg: string;
  copiedMsg: string;
  failedMsg: string;
}): Promise<{ ok: boolean; channel: 'native_share' | 'clipboard' | 'cancelled' | 'failed'; message: string }> {
  try {
    const res = await Share.share({ title: opts.title, message: opts.text, ...(opts.url ? { url: opts.url } : {}) });
    if (res.action === Share.dismissedAction) return { ok: false, channel: 'cancelled', message: opts.cancelledMsg };
    return { ok: true, channel: 'native_share', message: opts.sharedMsg };
  } catch {
    return (await copyToClipboard(opts.text))
      ? { ok: true, channel: 'clipboard', message: opts.copiedMsg }
      : { ok: false, channel: 'failed', message: opts.failedMsg };
  }
}

export function resolveRendererEndpoint(opts: {
  rendererUrl?: string | null;
  serverBaseUrl?: string | null;
  queryParams: readonly string[];
  envKeys: readonly string[];
  normalize: (raw: string) => string;
  defaultPath: string;
  allowDevLocal?: boolean;
}): string {
  if (opts.rendererUrl?.trim()) return opts.normalize(opts.rendererUrl);
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.search) {
    try {
      const params = new URLSearchParams(window.location.search);
      for (const key of opts.queryParams) {
        const val = params.get(key)?.trim();
        if (val && isTrustedRendererOrigin(val, opts.allowDevLocal)) return opts.normalize(val);
      }
    } catch { /* ignore */ }
  }
  if (typeof process !== 'undefined' && process.env) {
    for (const key of opts.envKeys) {
      const val = process.env[key]?.trim();
      if (val) return opts.normalize(val);
    }
  }
  return `${resolveSocialHttpBaseUrl(opts.serverBaseUrl)}${opts.defaultPath}`;
}

const OPAQUE_PROXY_ERROR_RE = /^\s*(?:error\s*code\s*:?\s*\d+|<!doctype\b|<html\b|not found|bad gateway|service unavailable|gateway timeout|internal server error)\b/i;

export async function readResponseErrorMessage(
  res: Response,
  fallback: string,
  opts?: { maxLen?: number; rateLimitLabel?: string },
): Promise<string> {
  if (res.status === 429 && opts?.rateLimitLabel) {
    const retrySec = Number.parseInt(res.headers.get('Retry-After') ?? '', 10);
    const waitText = Number.isFinite(retrySec) && retrySec > 0 ? `in ${Math.max(1, Math.ceil(retrySec / 60))}m` : 'shortly';
    return `Hourly ${opts.rateLimitLabel} limit reached — try again ${waitText}.`;
  }
  try {
    const text = await res.text();
    if (text) {
      try {
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed.error && !OPAQUE_PROXY_ERROR_RE.test(parsed.error)) {
          return toFriendlyError(parsed.error, fallback);
        }
      } catch {
        const trimmed = text.trim();
        if (res.status === 404 || res.status >= 500 || OPAQUE_PROXY_ERROR_RE.test(trimmed)) {
          return toFriendlyError(fallback, fallback);
        }
        return toFriendlyError(trimmed.slice(0, opts?.maxLen ?? 180), fallback);
      }
    }
  } catch { /* ignore */ }
  return toFriendlyError(fallback, fallback);
}
