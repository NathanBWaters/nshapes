import { Redirect } from 'expo-router';

/**
 * Catch-all fallback for unmatched routes (e.g. stripped `/dev/*` routes in
 * production or malformed `nshapes://` deep links). Prevents Expo Router's
 * default developer "Unmatched Route / Sitemap" screen from ever appearing.
 */
export default function NotFoundRoute() {
  return <Redirect href="/" />;
}
