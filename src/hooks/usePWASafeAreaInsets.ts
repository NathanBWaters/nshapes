import { useContext, useEffect, useMemo, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

type EdgeInsets = { top: number; right: number; bottom: number; left: number };

const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const webEnvInsetCache = new Map<string, EdgeInsets>();

/**
 * Reads numeric CSS `env(safe-area-inset-*)` values on web when available
 * (e.g. notched iPhones in landscape with `viewport-fit=cover`), cached per
 * orientation & viewport dimensions to avoid repeated DOM probe layout reflows.
 */
function readWebEnvSafeAreaInsets(cacheKey: string): EdgeInsets {
  if (typeof document === 'undefined' || typeof window === 'undefined' || !document.body) {
    return ZERO_INSETS;
  }
  const cached = webEnvInsetCache.get(cacheKey);
  if (cached) return cached;
  try {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;pointer-events:none;' +
      'padding-top:var(--safe-area-inset-top,env(safe-area-inset-top,0px));' +
      'padding-right:var(--safe-area-inset-right,env(safe-area-inset-right,0px));' +
      'padding-bottom:var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px));' +
      'padding-left:var(--safe-area-inset-left,env(safe-area-inset-left,0px));';
    document.body.appendChild(probe);
    const cs = window.getComputedStyle(probe);
    const parsed: EdgeInsets = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0,
    };
    document.body.removeChild(probe);
    if (webEnvInsetCache.size >= 8) webEnvInsetCache.clear();
    webEnvInsetCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return ZERO_INSETS;
  }
}

/**
 * Hook that provides orientation-aware safe area insets with web & PWA fallback support.
 *
 * In iOS Safari / PWA (standalone) mode, react-native-safe-area-context often returns 0
 * for bottom and landscape horizontal insets. This hook re-evaluates on orientation
 * changes via `useWindowDimensions()`, reads CSS `env(safe-area-inset-*)` on web, and
 * applies safe fallbacks in PWA standalone mode (smaller bottom bar + horizontal guard
 * in landscape).
 */
export function usePWASafeAreaInsets() {
  const ctxInsets = useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
  const { top: insetTop, right: insetRight, bottom: insetBottom, left: insetLeft } = ctxInsets;
  const { width, height } = useWindowDimensions();
  const [viewportTick, setViewportTick] = useState(0);
  const isLandscape = width > height;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const win = window;
    const vv = win.visualViewport;
    const bump = () => {
      webEnvInsetCache.clear();
      setViewportTick((n) => n + 1);
    };
    const hasWin = typeof win.addEventListener === 'function' && typeof win.removeEventListener === 'function';
    const hasVv = typeof vv?.addEventListener === 'function' && typeof vv?.removeEventListener === 'function';
    if (hasWin) win.addEventListener('orientationchange', bump, { passive: true });
    if (hasVv) vv.addEventListener('resize', bump, { passive: true });
    return () => {
      if (hasWin && typeof win.removeEventListener === 'function') win.removeEventListener('orientationchange', bump);
      if (hasVv && typeof vv?.removeEventListener === 'function') vv.removeEventListener('resize', bump);
    };
  }, []);

  return useMemo(() => {
    // Reference viewportTick so memo re-probes CSS env(safe-area-inset-*) when web chrome resizes.
    void viewportTick;
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return { top: insetTop, right: insetRight, bottom: insetBottom, left: insetLeft };
    }

    const vv = window.visualViewport;
    const cacheKey = `${width}x${height}:${isLandscape ? 'L' : 'P'}:${Math.round(vv?.width ?? 0)}x${Math.round(vv?.height ?? 0)}`;
    const envInsets = readWebEnvSafeAreaInsets(cacheKey);
    const top = Math.max(insetTop, envInsets.top);
    let bottom = Math.max(insetBottom, envInsets.bottom);
    let left = Math.max(insetLeft, envInsets.left);
    let right = Math.max(insetRight, envInsets.right);

    // Check for iOS standalone mode (PWA added to home screen)
    const isIOSStandalone = (window.navigator as { standalone?: boolean } | undefined)?.standalone === true;
    // Check for Android/Chrome PWA mode
    const isAndroidPWA = Boolean(window.matchMedia?.('(display-mode: standalone)').matches);
    const isPWA = isIOSStandalone || isAndroidPWA;

    if (isPWA && bottom === 0) {
      // iOS landscape home indicator is ~21px vs ~34px in portrait
      bottom = isLandscape ? 21 : 34;
    }

    // Notched iPhone in landscape standalone PWA when env() is unavailable
    if (isIOSStandalone && isLandscape && left === 0 && right === 0 && Math.min(width, height) <= 440) {
      left = 20;
      right = 20;
    }

    return { top, right, bottom, left };
  }, [insetTop, insetRight, insetBottom, insetLeft, width, height, isLandscape, viewportTick]);
}
