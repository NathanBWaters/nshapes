import { AppState, type AppStateStatus, Platform } from 'react-native';

type Listener = (active: boolean) => void;

const readInitialActive = (): boolean => {
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined' && typeof document.visibilityState === 'string') {
      return document.visibilityState !== 'hidden';
    }
    return true;
  }
  const current = AppState?.currentState;
  if (current === 'background' || current === 'inactive') {
    return false;
  }
  return true;
};

let rawActive = readInitialActive();
let externallyPaused = false;
let isAppActive = rawActive && !externallyPaused;
const listeners = new Set<Listener>();
const foregroundListeners = new Set<Listener>();
const onlineListeners = new Set<Listener>();
let initialized = false;

const recomputeActive = () => {
  const next = rawActive && !externallyPaused;
  if (isAppActive === next) return;
  isAppActive = next;
  listeners.forEach(fn => {
    try {
      fn(next);
    } catch {
      /* listener errors shouldn't break lifecycle broadcast */
    }
  });
};

const setActive = (next: boolean) => {
  const changed = rawActive !== next;
  rawActive = next;
  if (changed) {
    foregroundListeners.forEach(fn => {
      try {
        fn(next);
      } catch {
        /* listener errors shouldn't break foreground broadcast */
      }
    });
  }
  recomputeActive();
};

const setOnline = (online: boolean) => {
  onlineListeners.forEach(fn => {
    try {
      fn(online);
    } catch {
      /* listener errors shouldn't break the broadcast */
    }
  });
};

const installListeners = () => {
  if (initialized) return;
  initialized = true;

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      setActive(document.visibilityState !== 'hidden');
    });
    document.addEventListener('freeze', () => setActive(false));
    document.addEventListener('resume', () => {
      setActive(document.visibilityState !== 'hidden');
    });
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pagehide', () => setActive(false));
    window.addEventListener('pageshow', () => {
      const visible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;
      setActive(visible);
    });
    window.addEventListener('online', () => setOnline(true));
    window.addEventListener('offline', () => setOnline(false));
  }

  if (Platform.OS !== 'web' && AppState && typeof AppState.addEventListener === 'function') {
    try {
      AppState.addEventListener('change', (nextState: AppStateStatus) => {
        setActive(nextState === 'active');
      });
    } catch {
      /* AppState native module unavailable (e.g. Jest node environment) */
    }
  }
};

installListeners();

/** Returns true when the app or browser tab is actively in the foreground and not externally paused (e.g. by an ad). */
export const getIsAppActive = (): boolean => isAppActive;

/** Returns true when the browser tab / OS app is in the foreground (ignores external ad pauses). */
export const getIsForegroundActive = (): boolean => rawActive;

/** Returns true when paused externally (e.g. while a CrazyGames video ad is loading or playing). */
export const getIsExternallyPaused = (): boolean => externallyPaused;

/**
 * Pause or resume app-wide active state independently of tab/OS visibility (e.g. during CrazyGames ads).
 * Pauses LabMode battle timers and Reanimated loops via `useAppActive()` while letting audio stay controlled
 * independently by `setAdAudioMuted` strictly on `adStarted` / `adFinished` / `adError`.
 */
export const setExternalPause = (paused: boolean): void => {
  const next = Boolean(paused);
  if (externallyPaused === next) return;
  externallyPaused = next;
  recomputeActive();
};

/** Subscribe to app active transitions (foreground AND not externally paused); returns an unsubscribe callback. */
export const subscribeAppActive = (listener: Listener): (() => void) => {
  installListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Subscribe strictly to OS/tab foreground visibility transitions (ignores external ad pauses). */
export const subscribeForegroundActive = (listener: Listener): (() => void) => {
  installListeners();
  foregroundListeners.add(listener);
  return () => {
    foregroundListeners.delete(listener);
  };
};

/** The browser found or lost a network (web only). It is a hint: check the line, do not trust it. */
export const subscribeOnline = (listener: Listener): (() => void) => {
  installListeners();
  onlineListeners.add(listener);
  return () => {
    onlineListeners.delete(listener);
  };
};

/** Test helper: the network comes or goes. */
export const __setOnlineForTests = (online: boolean): void => setOnline(online);

/** Test helper to drive foreground/background transitions deterministically. */
export const __setAppActiveForTests = (active: boolean): void => {
  setActive(active);
};
