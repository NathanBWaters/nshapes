/**
 * Code-splitting helpers with idempotent chunk preloading & zero-delay idle prefetch.
 *
 * - In Metro (Web / iOS / Android): wraps standard `React.lazy(() => import(...))`
 *   so Metro splits heavy modes & modals into real async chunks out of `entry.js`.
 * - In Jest (`NODE_ENV === 'test'`): `babel.config.js` rewrites `lazySplit` /
 *   `lazySplitNamed` calls to `__lazySplitSync` / `__lazySplitNamedSync` so
 *   existing synchronous React Testing Library suites resolve on frame 0 with
 *   zero Suspense flakes while still exercising the real module & Jest mocks.
 */
import React, { Suspense, lazy } from 'react';
import { Platform, View } from 'react-native';
import { COLORS } from '@/utils/colors';

export type LazySplitComponent<P extends object> = React.ComponentType<P> & {
  /** Idempotently kick off downloading & parsing this split chunk ahead of navigation. */
  preload: () => void;
};

export interface LazyModuleLoader<M> {
  /** Asynchronously load the module chunk (idempotent, caches resolved module). */
  load: () => Promise<M>;
  /** Synchronously return the module once loaded (or immediately in Jest). */
  getCached: () => M | null;
  /** Idempotently prefetch the chunk ahead of time. */
  preload: () => void;
}

/**
 * Create a cached dynamic-import module loader for non-component helpers (e.g.
 * `applyCopiedBuild`, `lookupFeedbackItem`) that should stay out of the boot bundle.
 */
export function lazyModuleLoader<M>(loader: () => Promise<M>): LazyModuleLoader<M> {
  let cachedMod: M | null = null;
  let cachedPromise: Promise<M> | null = null;
  const load = () => {
    if (cachedMod) return Promise.resolve(cachedMod);
    if (!cachedPromise) {
      cachedPromise = loader()
        .then(mod => {
          cachedMod = mod;
          return mod;
        })
        .catch(err => {
          cachedPromise = null;
          throw err;
        });
    }
    return cachedPromise;
  };
  return {
    load,
    getCached: () => cachedMod,
    preload: () => {
      void load().catch(() => undefined);
    },
  };
}

/**
 * Jest-only synchronous module loader inserted automatically by `babel.config.js`
 * when `NODE_ENV === 'test'`.
 */
export function __lazyModuleLoaderSync<M>(syncLoader: () => M): LazyModuleLoader<M> {
  let cachedMod: M | null = null;
  const resolveSync = () => {
    if (!cachedMod) cachedMod = syncLoader();
    return cachedMod;
  };
  return {
    load: () => Promise.resolve(resolveSync()),
    getCached: resolveSync,
    preload: () => {},
  };
}

/**
 * Create a code-split React component from a dynamic default-export `import()`.
 * Keep the literal `() => import('./Path')` directly at the callsite so Metro
 * recognizes the async chunk boundary.
 */
export function lazySplit<P extends object>(
  loader: () => Promise<{ default: React.ComponentType<P> }>,
): LazySplitComponent<P> {
  let cachedPromise: Promise<{ default: React.ComponentType<P> }> | null = null;
  const load = () => {
    if (!cachedPromise) {
      cachedPromise = loader().catch(err => {
        // Clear failed promise so subsequent attempts (e.g. after flaky offline tap) can retry cleanly.
        cachedPromise = null;
        throw err;
      });
    }
    return cachedPromise;
  };
  const LazyComp = lazy(load) as unknown as LazySplitComponent<P>;
  LazyComp.preload = () => {
    void load().catch(() => undefined);
  };
  return LazyComp;
}

/**
 * Create a code-split React component from a named export of a dynamic `import()`.
 */
export function lazySplitNamed<
  M extends Record<string, unknown>,
  K extends keyof M,
  P extends object = M[K] extends React.ComponentType<infer Props> ? (Props extends object ? Props : Record<string, unknown>) : Record<string, unknown>,
>(
  loader: () => Promise<M>,
  exportName: K,
): LazySplitComponent<P> {
  let cachedPromise: Promise<{ default: React.ComponentType<P> }> | null = null;
  const load = () => {
    if (!cachedPromise) {
      cachedPromise = loader()
        .then(mod => ({ default: mod[exportName] as React.ComponentType<P> }))
        .catch(err => {
          cachedPromise = null;
          throw err;
        });
    }
    return cachedPromise;
  };
  const LazyComp = lazy(load) as unknown as LazySplitComponent<P>;
  LazyComp.preload = () => {
    void load().catch(() => undefined);
  };
  return LazyComp;
}

/**
 * Jest-only synchronous wrapper inserted automatically by `babel.config.js` when
 * `NODE_ENV === 'test'`. Resolves lazily on first render so `jest.mock()` hoisting
 * and module isolation behave identically to normal imports.
 */
export function __lazySplitSync<P extends object>(
  syncLoader: () => { default?: React.ComponentType<P> } | React.ComponentType<P>,
): LazySplitComponent<P> {
  let cached: React.ComponentType<P> | null = null;
  const SyncComp: React.FC<P> = props => {
    if (!cached) {
      const mod = syncLoader();
      cached =
        typeof mod === 'function'
          ? mod
          : ((mod as { default?: React.ComponentType<P> }).default ?? null);
    }
    if (!cached) return null;
    const Comp = cached;
    return <Comp {...props} />;
  };
  const out = SyncComp as LazySplitComponent<P>;
  out.preload = () => {};
  return out;
}

/**
 * Jest-only synchronous named-export wrapper inserted automatically by `babel.config.js`
 * when `NODE_ENV === 'test'`.
 */
export function __lazySplitNamedSync<
  M extends Record<string, unknown>,
  K extends keyof M,
  P extends object = M[K] extends React.ComponentType<infer Props> ? (Props extends object ? Props : Record<string, unknown>) : Record<string, unknown>,
>(
  syncLoader: () => M,
  exportName: K,
): LazySplitComponent<P> {
  let cached: React.ComponentType<P> | null = null;
  const SyncComp: React.FC<P> = props => {
    if (!cached) {
      const mod = syncLoader();
      cached = (mod?.[exportName] as React.ComponentType<P>) ?? null;
    }
    if (!cached) return null;
    const Comp = cached;
    return <Comp {...props} />;
  };
  const out = SyncComp as LazySplitComponent<P>;
  out.preload = () => {};
  return out;
}

const ScreenFallback: React.FC = () => (
  <View style={{ flex: 1, backgroundColor: COLORS.paperBeige }} />
);

/** Clean Suspense wrapper for lazy full-screen routes (warm paper background, zero flash). */
export const LazyScreenBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<ScreenFallback />}>{children}</Suspense>
);

/** Clean Suspense wrapper for lazy overlays & modals (renders nothing while chunk loads). */
export const LazyModalBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={null}>{children}</Suspense>
);

/**
 * Schedule staggered idle chunk preloading on Web after initial paint so tapping
 * any mode or Camp button opens immediately without bloating cold-boot parse CPU.
 */
export function prefetchOnIdle(
  preloaders: readonly (() => void)[],
  initialDelayMs = 450,
  staggerMs = 280,
): () => void {
  if (
    Platform.OS !== 'web' ||
    typeof window === 'undefined' ||
    (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')
  ) {
    return () => {};
  }

  let cancelled = false;
  const timers: ReturnType<typeof setTimeout>[] = [];
  const idleHandles: number[] = [];
  const win = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  const runItem = (idx: number) => {
    if (cancelled || idx >= preloaders.length) return;
    const trigger = () => {
      if (cancelled) return;
      try {
        preloaders[idx]();
      } catch {
        // Ignore speculative prefetch errors
      }
      if (idx + 1 < preloaders.length) {
        timers.push(setTimeout(() => runItem(idx + 1), staggerMs));
      }
    };
    if (typeof win.requestIdleCallback === 'function') {
      idleHandles.push(win.requestIdleCallback(trigger, { timeout: 1200 }));
    } else {
      trigger();
    }
  };

  timers.push(setTimeout(() => runItem(0), initialDelayMs));

  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
    if (typeof win.cancelIdleCallback === 'function') {
      idleHandles.forEach(id => win.cancelIdleCallback!(id));
    }
  };
}
