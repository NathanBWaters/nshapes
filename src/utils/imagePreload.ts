/** Unified cross-platform image prefetch & Web off-thread pre-decode cache. */
import { Image, Platform, type ImageSourcePropType } from 'react-native';

const decodedWebImages = new Map<string, HTMLImageElement>();
const inflightWebDecodes = new Map<string, Promise<HTMLImageElement | null>>();
const prefetchedUris = new Set<string>();

export function resolveImageSourceUri(source: ImageSourcePropType | string | null | undefined): string | null {
  if (source == null) return null;
  const raw: unknown = source;
  if (typeof raw === 'string') return raw || null;
  if (typeof raw === 'number') {
    const resolveAsset = (Image as unknown as { resolveAssetSource?: (s: number) => { uri?: string } | null }).resolveAssetSource;
    if (typeof resolveAsset === 'function') {
      try {
        const uri = resolveAsset(raw)?.uri;
        return typeof uri === 'string' && uri ? uri : null;
      } catch { return null; }
    }
    return null;
  }
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const uri = resolveImageSourceUri(item as ImageSourcePropType | string | null | undefined);
      if (uri) return uri;
    }
    return null;
  }
  if (typeof raw === 'object') {
    const obj = raw as { default?: ImageSourcePropType | string; uri?: unknown };
    if ('default' in obj && obj.default !== undefined) return resolveImageSourceUri(obj.default);
    if (typeof obj.uri === 'string' && obj.uri) return obj.uri;
  }
  return null;
}

export function getDecodedWebImage(source: ImageSourcePropType | null | undefined): HTMLImageElement | null {
  if (Platform.OS !== 'web') return null;
  const uri = resolveImageSourceUri(source);
  const cached = uri ? decodedWebImages.get(uri) : undefined;
  return cached && cached.complete && cached.naturalWidth > 0 ? cached : null;
}

function warmRnwImageCache(uri: string): void {
  if (prefetchedUris.has(uri)) return;
  prefetchedUris.add(uri);
  if (typeof Image.prefetch !== 'function') return;
  try {
    const res = Image.prefetch(uri);
    if (res && typeof res.catch === 'function') res.catch(() => { prefetchedUris.delete(uri); });
  } catch {
    prefetchedUris.delete(uri);
  }
}

export function loadDecodedWebImage(source: ImageSourcePropType | null | undefined): Promise<HTMLImageElement | null> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.Image !== 'function') {
    return Promise.resolve(null);
  }
  const uri = resolveImageSourceUri(source);
  if (!uri) return Promise.resolve(null);

  const existing = decodedWebImages.get(uri);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    warmRnwImageCache(uri);
    return Promise.resolve(existing);
  }
  const inflight = inflightWebDecodes.get(uri);
  if (inflight) return inflight;

  const promise = new Promise<HTMLImageElement | null>(resolve => {
    const img = new window.Image();
    img.decoding = 'async';
    const done = () => {
      inflightWebDecodes.delete(uri);
      if (img.naturalWidth > 0) {
        decodedWebImages.set(uri, img);
        warmRnwImageCache(uri);
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onload = () => (typeof img.decode === 'function' ? img.decode().then(done, done) : done());
    img.onerror = () => { inflightWebDecodes.delete(uri); resolve(null); };
    img.src = uri;
  });
  inflightWebDecodes.set(uri, promise);
  return promise;
}

export async function prefetchImageSource(source: ImageSourcePropType | null | undefined): Promise<void> {
  if (source == null) return;
  if (Platform.OS === 'web') {
    await loadDecodedWebImage(source);
    return;
  }
  const uri = resolveImageSourceUri(source);
  if (!uri || prefetchedUris.has(uri)) return;
  prefetchedUris.add(uri);
  if (typeof Image.prefetch === 'function') {
    try { await Image.prefetch(uri); } catch { prefetchedUris.delete(uri); }
  }
}

export async function prefetchImageSources(sources: readonly (ImageSourcePropType | null | undefined)[]): Promise<void> {
  const seen = new Set<ImageSourcePropType>();
  const tasks: Promise<void>[] = [];
  for (const src of sources) {
    if (src != null && !seen.has(src)) {
      seen.add(src);
      tasks.push(prefetchImageSource(src));
    }
  }
  if (tasks.length > 0) await Promise.all(tasks);
}

export function scheduleIdlePrefetch(task: () => void, fallbackDelayMs = 120): () => void {
  let cancelled = false;
  const run = () => { if (!cancelled) task(); };
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const ric = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof ric.requestIdleCallback === 'function') {
      const id = ric.requestIdleCallback(run, { timeout: Math.max(400, fallbackDelayMs) });
      return () => { cancelled = true; ric.cancelIdleCallback?.(id); };
    }
  }
  const timer = setTimeout(run, fallbackDelayMs);
  return () => { cancelled = true; clearTimeout(timer); };
}

export function clearImagePreloadCacheForTest(): void {
  decodedWebImages.clear();
  inflightWebDecodes.clear();
  prefetchedUris.clear();
}
