import { Platform } from 'react-native';
import { Redirect, useGlobalSearchParams } from 'expo-router';
import { isCrazyGamesBuild } from '@/platform/crazygames';
import Home from './index';

const isSubpathIndexHtml = (): boolean => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const pathname = window.location?.pathname ?? '';
  return pathname.length > 1 && /\/index\.html$/i.test(pathname);
};

const firstStr = (v: string | string[] | undefined): string | undefined => {
  const raw = Array.isArray(v) ? v[0] : v;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
};

const useSafeGlobalSearchParams: () => Record<string, string | string[] | undefined> =
  typeof useGlobalSearchParams === 'function' ? useGlobalSearchParams : () => ({});

/**
 * Catch-all fallback for unmatched routes (e.g. stripped `/dev/*` routes in
 * production or malformed `trioevo://` deep links). Preserves recognized deep-link
 * query params (`coop`, `coopServer`, `fighter`, `style`) when redirecting home.
 */
export default function NotFoundRoute() {
  const params = useSafeGlobalSearchParams();
  if (isCrazyGamesBuild() || isSubpathIndexHtml()) {
    return <Home />;
  }
  const preserved: Record<string, string> = {};
  for (const key of ['coop', 'coopServer', 'fighter', 'style'] as const) {
    const val = firstStr(params[key]);
    if (val) preserved[key] = val;
  }
  if (Object.keys(preserved).length > 0) {
    return <Redirect href={{ pathname: '/', params: preserved }} />;
  }
  return <Redirect href="/" />;
}
