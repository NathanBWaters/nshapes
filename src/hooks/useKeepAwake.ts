/**
 * Cross-platform screen Wake Lock hook obeying TrioEvo single-lifecycle guardrails.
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
 * Default inactivity timeout (3 minutes) before automatically releasing Web WakeLock
 * so an idle phone dims and sleeps instead of burning OLED indefinitely.
 */
export const KEEP_AWAKE_IDLE_TIMEOUT_MS = 3 * 60 * 1000;

const ACTIVITY_EVENTS = ['pointerdown', 'touchstart', 'keydown'] as const;
const ACTIVITY_RESET_THROTTLE_MS = 1000;

/**
 * Keep the screen from auto-locking while `active` is true and the app/tab is
 * in the foreground (`appActive === true`). On Web, automatically releases WakeLock
 * after `idleTimeoutMs` with zero touch/pointer/keyboard input and re-acquires
 * seamlessly on the next interaction while `active` remains true.
 */
export function useKeepAwake(
  active: boolean = true,
  tag: string = 'trioevo-gameplay',
  idleTimeoutMs: number = KEEP_AWAKE_IDLE_TIMEOUT_MS
): void {
  const appActive = useAppActive();
  const shouldKeepAwake = Boolean(active && appActive);

  useEffect(() => {
    if (!shouldKeepAwake) return;

    let cancelled = false;

    if (Platform.OS === 'web') {
      let sentinel: WakeLockSentinelLike | null = null;
      let releaseCleanup: (() => void) | null = null;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      let idleReleased = false;
      let activityAttached = false;
      let lastActivityResetMs = 0;

      const clearIdleTimer = () => {
        if (idleTimer !== null) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
      };

      const detachReleaseListener = () => {
        if (releaseCleanup) {
          releaseCleanup();
          releaseCleanup = null;
        }
      };

      const releaseSentinel = () => {
        detachReleaseListener();
        const activeSentinel = sentinel;
        sentinel = null;
        if (activeSentinel && typeof activeSentinel.release === 'function') {
          void activeSentinel.release().catch(() => {});
        }
      };

      const armIdleTimer = () => {
        clearIdleTimer();
        if (cancelled || !Number.isFinite(idleTimeoutMs) || idleTimeoutMs <= 0) return;
        idleTimer = setTimeout(() => {
          idleTimer = null;
          if (cancelled) return;
          idleReleased = true;
          releaseSentinel();
        }, idleTimeoutMs);
        (idleTimer as unknown as { unref?: () => void })?.unref?.();
      };

      const attachActivity = () => {
        if (
          activityAttached ||
          typeof window === 'undefined' ||
          typeof window.addEventListener !== 'function'
        ) {
          return;
        }
        activityAttached = true;
        for (const ev of ACTIVITY_EVENTS) {
          window.addEventListener(ev, handleUserActivity, { passive: true });
        }
      };

      const detachActivity = () => {
        if (
          !activityAttached ||
          typeof window === 'undefined' ||
          typeof window.removeEventListener !== 'function'
        ) {
          return;
        }
        activityAttached = false;
        for (const ev of ACTIVITY_EVENTS) {
          window.removeEventListener(ev, handleUserActivity);
        }
      };

      const requestWebWakeLock = async () => {
        if (cancelled || idleReleased || (sentinel && !sentinel.released)) return;
        const nav = (typeof navigator !== 'undefined' ? navigator : null) as NavigatorWithWakeLock | null;
        const requestFn = nav?.wakeLock?.request;
        if (typeof requestFn !== 'function') return;
        try {
          const acquired = await requestFn.call(nav!.wakeLock, 'screen');
          if (cancelled || idleReleased) {
            void acquired?.release?.().catch(() => {});
            return;
          }
          detachReleaseListener();
          sentinel = acquired;
          lastActivityResetMs = Date.now();
          armIdleTimer();
          if (typeof acquired.addEventListener === 'function') {
            const onReleased = () => {
              if (sentinel === acquired) sentinel = null;
              releaseCleanup = null;
              if (!cancelled && !idleReleased) void requestWebWakeLock();
            };
            acquired.addEventListener('release', onReleased, { once: true });
            releaseCleanup = () => acquired.removeEventListener?.('release', onReleased);
          }
        } catch {
          // Retry automatically on next user gesture via `handleUserActivity`
        }
      };

      function handleUserActivity() {
        if (cancelled) return;
        const now = Date.now();
        if (idleReleased || !sentinel || sentinel.released) {
          idleReleased = false;
          lastActivityResetMs = now;
          void requestWebWakeLock();
          return;
        }
        if (now - lastActivityResetMs >= ACTIVITY_RESET_THROTTLE_MS) {
          lastActivityResetMs = now;
          armIdleTimer();
        }
      }

      attachActivity();
      void requestWebWakeLock();

      return () => {
        cancelled = true;
        clearIdleTimer();
        detachActivity();
        releaseSentinel();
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
  }, [shouldKeepAwake, tag, idleTimeoutMs]);
}
