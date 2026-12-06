/**
 * Cross-platform screen Wake Lock hook obeying NShapes single-lifecycle guardrails.
 *
 * Uses `useAppActive()` from `./useAppActive` (never subscribes directly to
 * `AppState` or `visibilitychange`) so the screen stays awake during active
 * gameplay or Co-Op waiting screens and cleanly releases whenever backgrounded,
 * paused, or unmounted.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useAppActive } from './useAppActive';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void, options?: { once?: boolean }) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request?: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Keep the screen from auto-locking while `active` is true and the app/tab is
 * in the foreground (`appActive === true`).
 */
export function useKeepAwake(active: boolean = true, tag: string = 'nshapes-gameplay'): void {
  const appActive = useAppActive();
  const shouldKeepAwake = Boolean(active && appActive);

  useEffect(() => {
    if (!shouldKeepAwake) return;

    let cancelled = false;

    if (Platform.OS === 'web') {
      let sentinel: WakeLockSentinelLike | null = null;
      let releaseCleanup: (() => void) | null = null;
      let retryAttached = false;

      const detachRetry = () => {
        if (!retryAttached || typeof window === 'undefined') return;
        retryAttached = false;
        window.removeEventListener('pointerdown', handleUserRetry);
        window.removeEventListener('keydown', handleUserRetry);
      };

      const detachReleaseListener = () => {
        if (releaseCleanup) {
          releaseCleanup();
          releaseCleanup = null;
        }
      };

      const requestWebWakeLock = async () => {
        if (cancelled || (sentinel && !sentinel.released)) return;
        const nav = (typeof navigator !== 'undefined' ? navigator : null) as NavigatorWithWakeLock | null;
        const requestFn = nav?.wakeLock?.request;
        if (typeof requestFn !== 'function') return;
        try {
          const acquired = await requestFn.call(nav!.wakeLock, 'screen');
          if (cancelled) {
            void acquired?.release?.().catch(() => {});
            return;
          }
          detachReleaseListener();
          sentinel = acquired;
          detachRetry();
          if (typeof acquired.addEventListener === 'function') {
            const onReleased = () => {
              if (sentinel === acquired) sentinel = null;
              releaseCleanup = null;
              if (!cancelled) void requestWebWakeLock();
            };
            acquired.addEventListener('release', onReleased, { once: true });
            releaseCleanup = () => acquired.removeEventListener?.('release', onReleased);
          }
        } catch {
          if (!cancelled && !retryAttached && typeof window !== 'undefined') {
            retryAttached = true;
            window.addEventListener('pointerdown', handleUserRetry, { passive: true });
            window.addEventListener('keydown', handleUserRetry, { passive: true });
          }
        }
      };

      function handleUserRetry() {
        void requestWebWakeLock();
      }

      void requestWebWakeLock();

      return () => {
        cancelled = true;
        detachRetry();
        detachReleaseListener();
        const activeSentinel = sentinel;
        sentinel = null;
        if (activeSentinel && typeof activeSentinel.release === 'function') {
          void activeSentinel.release().catch(() => {});
        }
      };
    }

    let acquiredNative = false;
    let keepAwakeMod: {
      activateKeepAwakeAsync?: (t?: string) => Promise<void>;
      deactivateKeepAwake?: (t?: string) => Promise<void> | void;
    } | null = null;

    void import('expo-keep-awake')
      .then(async mod => {
        keepAwakeMod = mod;
        if (cancelled) return;
        if (typeof mod.activateKeepAwakeAsync === 'function') {
          await mod.activateKeepAwakeAsync(tag);
          if (cancelled) {
            try {
              await mod.deactivateKeepAwake?.(tag);
            } catch {
              // ignore deactivate errors if already released
            }
          } else {
            acquiredNative = true;
          }
        }
      })
      .catch(() => {
        // Native wake lock unavailable or rejected (e.g. Jest / restricted host)
      });

    return () => {
      cancelled = true;
      if (acquiredNative && keepAwakeMod?.deactivateKeepAwake) {
        try {
          const maybePromise = keepAwakeMod.deactivateKeepAwake(tag);
          if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
            void (maybePromise as Promise<void>).catch(() => {});
          }
        } catch {
          // ignore ERR_KEEP_AWAKE_TAG_INVALID on defensive cleanup
        }
      }
    };
  }, [shouldKeepAwake, tag]);
}
