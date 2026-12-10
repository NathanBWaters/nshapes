/**
 * Unified cross-platform image prefetch & Web pre-decode cache (`imagePreload.ts`).
 *
 * Solves two iPhone 14 Mobile Safari + React Native Web bottlenecks:
 *  1. `react-native-web`'s `<Image>` starts in `IDLE` (blank frame 1) unless
 *     `Image.prefetch(uri)` has populated `ImageUriCache`. Calling `prefetchImageSource`
 *     warms `ImageUriCache` so every `<Image>` mounts immediately in `LOADED` state.
 *  2. Web `<canvas>` sprite renderers (`EnemySpriteRig`) need a synchronous
 *     `HTMLImageElement` (`complete && naturalWidth > 0`) that has already passed
 *     `img.decode()` off the main thread so frame 0 draws instantaneously with zero
 *     decode stall and zero pop-in.
 */
import { Image, Platform, type ImageSourcePropType } from 'react-native';

const decodedWebImages = new Map<string, HTMLImageElement>();
const inflightWebDecodes = new Map<string, Promise<HTMLImageElement | null>>();
const prefetchedUris = new Set<string>();

/** Resolve a Metro static `require(...)` or `{ uri }` image source to its runtime URI string. */
export function resolveImageSourceUri(
  source: ImageSourcePropType | string | null | undefined
): string | null {
  if (source == null) return null;

  const raw: unknown = source;
  if (typeof raw === 'string') {
    return raw.length > 0 ? raw : null;
  }

  if (typeof raw === 'number') {
    const resolveAsset = (
      Image as unknown as { resolveAssetSource?: (s: number) => { uri?: string } | null }
    ).resolveAssetSource;
    if (typeof resolveAsset === 'function') {
      try {
        const resolved = resolveAsset(raw);
        if (resolved && typeof resolved.uri === 'string' && resolved.uri.length > 0) {
          return resolved.uri;
        }
      } catch {
        // Ignore resolver errors in synthetic/test environments
      }
    }
    return null;
  }

  if (Array.isArray(raw)) {
    for (let i = 0; i < raw.length; i++) {
      const uri = resolveImageSourceUri(raw[i] as ImageSourcePropType | string | null | undefined);
      if (uri) return uri;
    }
    return null;
  }

  if (typeof raw === 'object') {
    const obj = raw as { default?: ImageSourcePropType | string; uri?: unknown };
    if ('default' in obj && obj.default !== undefined) {
      return resolveImageSourceUri(obj.default);
    }
    if (typeof obj.uri === 'string' && obj.uri.length > 0) {
      return obj.uri;
    }
  }

  return null;
}

/**
 * Synchronously return an already-decoded `HTMLImageElement` on Web (or `null` if not yet warmed).
 * Used on frame 0 by Web `<canvas>` sprite renderers to draw immediately with zero blank flash.
 */
export function getDecodedWebImage(
  source: ImageSourcePropType | null | undefined
): HTMLImageElement | null {
  if (Platform.OS !== 'web') return null;
  const uri = resolveImageSourceUri(source);
  if (!uri) return null;
  const cached = decodedWebImages.get(uri);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return cached;
  }
  return null;
}

function warmRnwImageCache(uri: string): void {
  if (prefetchedUris.has(uri)) return;
  prefetchedUris.add(uri);
  if (typeof Image.prefetch === 'function') {
    try {
      const res = Image.prefetch(uri);
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          prefetchedUris.delete(uri);
        });
      }
    } catch {
      prefetchedUris.delete(uri);
    }
  }
}

/**
 * Fetch and asynchronously decode an image off the main thread on Web (`img.decode()`),
 * caching the ready `HTMLImageElement` AND warming RNW's `ImageUriCache`.
 */
export function loadDecodedWebImage(
  source: ImageSourcePropType | null | undefined
): Promise<HTMLImageElement | null> {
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

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new window.Image();
    img.decoding = 'async';

    const finishSuccess = () => {
      inflightWebDecodes.delete(uri);
      if (img.naturalWidth > 0) {
        decodedWebImages.set(uri, img);
        warmRnwImageCache(uri);
        resolve(img);
      } else {
        resolve(null);
      }
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finishSuccess, finishSuccess);
      } else {
        finishSuccess();
      }
    };

    img.onerror = () => {
      inflightWebDecodes.delete(uri);
      resolve(null);
    };

    img.src = uri;
  });

  inflightWebDecodes.set(uri, promise);
  return promise;
}

/**
 * Cross-platform proactive image prefetch:
 *  - Web: downloads + runs `img.decode()` + marks RNW `ImageUriCache` as `LOADED`.
 *  - iOS / Android: calls `Image.prefetch(uri)` when backed by a network/file URI.
 */
export async function prefetchImageSource(
  source: ImageSourcePropType | null | undefined
): Promise<void> {
  if (source == null) return;

  if (Platform.OS === 'web') {
    await loadDecodedWebImage(source);
    return;
  }

  const uri = resolveImageSourceUri(source);
  if (!uri || prefetchedUris.has(uri)) return;
  prefetchedUris.add(uri);
  if (typeof Image.prefetch === 'function') {
    try {
      await Image.prefetch(uri);
    } catch {
      prefetchedUris.delete(uri);
    }
  }
}

/** Deduplicated parallel prefetch for a list of image sources. */
export async function prefetchImageSources(
  sources: readonly (ImageSourcePropType | null | undefined)[]
): Promise<void> {
  const seen = new Set<ImageSourcePropType>();
  const tasks: Promise<void>[] = [];
  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    if (src != null && !seen.has(src)) {
      seen.add(src);
      tasks.push(prefetchImageSource(src));
    }
  }
  if (tasks.length > 0) {
    await Promise.all(tasks);
  }
}

/**
 * Schedule a one-shot post-paint idle prefetch task without blocking initial frame paint.
 * Returns a cleanup callback suitable for React `useEffect`.
 */
export function scheduleIdlePrefetch(task: () => void, fallbackDelayMs = 120): () => void {
  let cancelled = false;
  const run = () => {
    if (!cancelled) task();
  };

  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof (window as unknown as { requestIdleCallback?: unknown }).requestIdleCallback === 'function'
  ) {
    const ric = (
      window as unknown as {
        requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      }
    );
    const id = ric.requestIdleCallback(run, { timeout: Math.max(400, fallbackDelayMs) });
    return () => {
      cancelled = true;
      if (typeof ric.cancelIdleCallback === 'function') {
        ric.cancelIdleCallback(id);
      }
    };
  }

  const timer = setTimeout(run, fallbackDelayMs);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

/** Test-only cache reset helper. */
export function clearImagePreloadCacheForTest(): void {
  decodedWebImages.clear();
  inflightWebDecodes.clear();
  prefetchedUris.clear();
}
