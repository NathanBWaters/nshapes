import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Single module-level reduced-motion gateway backed by `useSyncExternalStore`
 * (mirrors `src/utils/appLifecycle.ts` + `src/hooks/useAppActive.ts`).
 *
 * Mounting 40–100+ animated cards/avatars/FX nodes attaches at most ONE OS
 * listener (`matchMedia` on Web, `AccessibilityInfo` on Native) for the entire app.
 */
type Listener = () => void;

const listeners = new Set<Listener>();
let initialized = false;
let reducedMotion = false;

const readWebNow = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
};

const emit = (next: boolean) => {
  if (reducedMotion === next) return;
  reducedMotion = next;
  listeners.forEach(fn => {
    try {
      fn();
    } catch {
      /* listener errors must not break broadcast */
    }
  });
};

const ensureInitialized = () => {
  if (initialized) return;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    initialized = true;
    try {
      const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      reducedMotion = Boolean(mediaQuery.matches);
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', (event: MediaQueryListEvent) => {
          emit(Boolean(event.matches));
        });
      }
    } catch {
      reducedMotion = false;
    }
    return;
  }

  initialized = true;
  if (typeof AccessibilityInfo?.isReduceMotionEnabled === 'function') {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => emit(Boolean(enabled)))
      .catch(() => undefined);
  }
  if (typeof AccessibilityInfo?.addEventListener === 'function') {
    try {
      AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
        emit(Boolean(enabled));
      });
    } catch {
      /* AccessibilityInfo native module unavailable in minimal test env */
    }
  }
};

const subscribe = (listener: Listener): (() => void) => {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = (): boolean => {
  if (!initialized) {
    if (Platform.OS === 'web') {
      reducedMotion = readWebNow();
    }
    ensureInitialized();
  }
  return reducedMotion;
};

const getServerSnapshot = (): boolean => false;

/** Synchronously read the cached reduced-motion preference outside React. */
export function getIsReducedMotion(): boolean {
  return getSnapshot();
}

/** React hook returning true when the user prefers reduced motion (single app-wide listener). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
