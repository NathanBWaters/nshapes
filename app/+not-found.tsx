import { Platform } from 'react-native';
import { Redirect } from 'expo-router';
import { isCrazyGamesBuild } from '@/platform/crazygames';
import Home from './index';

const isSubpathIndexHtml = (): boolean => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const pathname = window.location?.pathname ?? '';
  return pathname.length > 1 && /\/index\.html$/i.test(pathname);
};

/**
 * Catch-all fallback for unmatched routes (e.g. stripped `/dev/*` routes in
 * production or malformed `trioevo://` deep links). On CrazyGames builds or
 * subpath-hosted `index.html`, render the live game directly instead of
 * `<Redirect href="/" />` so Expo Router never rewrites `location.pathname` to `/`.
 */
export default function NotFoundRoute() {
  if (isCrazyGamesBuild() || isSubpathIndexHtml()) {
    return <Home />;
  }
  return <Redirect href="/" />;
}
