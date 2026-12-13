/** Code-splitting helpers with idempotent preloading & Jest sync-rewrite hooks. */
import React, { Suspense, lazy } from 'react';
import { Platform, View } from 'react-native';
import { COLORS } from '@/utils/colors';

export type LazySplitComponent<P extends object> = React.ComponentType<P> & {
  preload: () => void;
};

export interface LazyModuleLoader<M> {
  load: () => Promise<M>;
  getCached: () => M | null;
  preload: () => void;
}

export function lazyModuleLoader<M>(loader: () => Promise<M>): LazyModuleLoader<M> {
  let cachedMod: M | null = null;
  let cachedPromise: Promise<M> | null = null;
  const load = () => {
    if (cachedMod) return Promise.resolve(cachedMod);
    if (!cachedPromise) {
      cachedPromise = loader()
        .then(mod => ((cachedMod = mod), mod))
        .catch(err => { cachedPromise = null; throw err; });
    }
    return cachedPromise;
  };
  return { load, getCached: () => cachedMod, preload: () => { void load().catch(() => undefined); } };
}

export function __lazyModuleLoaderSync<M>(syncLoader: () => M): LazyModuleLoader<M> {
  let cachedMod: M | null = null;
  const resolveSync = () => (cachedMod ??= syncLoader());
  return { load: () => Promise.resolve(resolveSync()), getCached: resolveSync, preload: () => {} };
}

export function lazySplit<P extends object>(
  loader: () => Promise<{ default: React.ComponentType<P> }>,
): LazySplitComponent<P> {
  let cachedPromise: Promise<{ default: React.ComponentType<P> }> | null = null;
  const load = () =>
    (cachedPromise ??= loader().catch(err => { cachedPromise = null; throw err; }));
  const LazyComp = lazy(load) as unknown as LazySplitComponent<P>;
  LazyComp.preload = () => { void load().catch(() => undefined); };
  return LazyComp;
}

export function lazySplitNamed<
  M extends Record<string, unknown>,
  K extends keyof M,
  P extends object = M[K] extends React.ComponentType<infer Props>
    ? (Props extends object ? Props : Record<string, unknown>)
    : Record<string, unknown>,
>(loader: () => Promise<M>, exportName: K): LazySplitComponent<P> {
  return lazySplit<P>(() => loader().then(mod => ({ default: mod[exportName] as React.ComponentType<P> })));
}

function makeSyncSplit<P extends object>(resolve: () => React.ComponentType<P> | null): LazySplitComponent<P> {
  let cached: React.ComponentType<P> | null = null;
  const SyncComp: React.FC<P> = props => {
    const Comp = (cached ??= resolve());
    return Comp ? <Comp {...props} /> : null;
  };
  const out = SyncComp as LazySplitComponent<P>;
  out.preload = () => {};
  return out;
}

export function __lazySplitSync<P extends object>(
  syncLoader: () => { default?: React.ComponentType<P> } | React.ComponentType<P>,
): LazySplitComponent<P> {
  return makeSyncSplit(() => {
    const mod = syncLoader();
    return typeof mod === 'function' ? mod : ((mod as { default?: React.ComponentType<P> }).default ?? null);
  });
}

export function __lazySplitNamedSync<
  M extends Record<string, unknown>,
  K extends keyof M,
  P extends object = M[K] extends React.ComponentType<infer Props>
    ? (Props extends object ? Props : Record<string, unknown>)
    : Record<string, unknown>,
>(syncLoader: () => M, exportName: K): LazySplitComponent<P> {
  return makeSyncSplit(() => (syncLoader()?.[exportName] as React.ComponentType<P>) ?? null);
}

const ScreenFallback: React.FC = () => <View style={{ flex: 1, backgroundColor: COLORS.paperBeige }} />;

export const LazyScreenBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={<ScreenFallback />}>{children}</Suspense>
);

export const LazyModalBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Suspense fallback={null}>{children}</Suspense>
);

export function prefetchOnIdle(
  preloaders: readonly (() => void)[],
  initialDelayMs = 450,
  staggerMs = 280,
): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')) {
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
      try { preloaders[idx](); } catch { /* ignore */ }
      if (idx + 1 < preloaders.length) timers.push(setTimeout(() => runItem(idx + 1), staggerMs));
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
    if (typeof win.cancelIdleCallback === 'function') idleHandles.forEach(id => win.cancelIdleCallback!(id));
  };
}
