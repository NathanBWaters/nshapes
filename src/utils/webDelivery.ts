/** Handing a file or a link to the browser: its share sheet, or a download. */
const isAbortError = (err: unknown): boolean =>
  Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');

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
