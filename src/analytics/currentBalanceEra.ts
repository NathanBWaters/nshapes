/**
 * Lightweight runtime-only Balance Era ID so client bundles & Cloudflare Workers
 * never cold-boot the 58 KB `balanceEras.json` fingerprint manifest.
 * Must match `currentEraId` in `src/analytics/balanceEras.json`.
 */
export const CURRENT_BALANCE_ERA_ID = 'E118';
