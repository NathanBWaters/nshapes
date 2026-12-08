/**
 * Single source of truth for bundled NShapes 3D 2D-cel enemy GLB assets (`assets/3d/enemies/*.glb`).
 *
 * IMPORTANT (Metro / TypeScript bundler invariant):
 *   Every static `require('../../assets/3d/enemies/<slug>.glb')` MUST point to an existing `.glb`
 *   file on disk or Metro/TypeScript will fail to bundle.
 *   As each Wave 2 family merges its sculpted `.glb` files into `assets/3d/enemies/`, add 1 line
 *   per built slug inside `ENEMY_3D_GLBS` below:
 *       '<slug>': require('../../assets/3d/enemies/<slug>.glb'),
 *   Any enemy whose slug is not yet listed gracefully returns `null` from `resolveEnemy3DGlbUrl`
 *   so callers can fall back cleanly to the 2D SVG rig with zero runtime or bundler errors.
 */
import { Asset } from 'expo-asset';
import {
  ALL_ENEMY_3D_NAMES,
  getEnemy3DProfile,
  type Enemy3DGlbSlug,
} from './enemy3DProfiles';
import { resolveWebRelativeUrl } from './webglResilience';

export { fetchGlbArrayBuffer } from './webglResilience';

export const ENEMY_3D_GLBS: Partial<Record<Enemy3DGlbSlug, unknown>> = {
  // Wave 1 smoke test (owned by core-arch)
  'training-dummy': require('../../assets/3d/enemies/training-dummy.glb'),

  // Wave 2 — rodents (add 1 line per built GLB slug upon merge)
  // Wave 2 — beasts (add 1 line per built GLB slug upon merge)
  // Wave 2 — winged (add 1 line per built GLB slug upon merge)
  // Wave 2 — reptiles (add 1 line per built GLB slug upon merge)
  // Wave 2 — bosses (add 1 line per built GLB slug upon merge)
};

async function resolveAssetModuleUrl(mod: unknown): Promise<string> {
  const unwrapped =
    mod && typeof mod === 'object' && 'default' in mod
      ? (mod as { default: unknown }).default
      : mod;

  if (typeof unwrapped === 'string') return resolveWebRelativeUrl(unwrapped);
  if (
    unwrapped &&
    typeof unwrapped === 'object' &&
    'uri' in unwrapped &&
    typeof (unwrapped as { uri?: unknown }).uri === 'string'
  ) {
    return resolveWebRelativeUrl((unwrapped as { uri: string }).uri);
  }
  const asset = Asset.fromModule(unwrapped as number);
  await asset.downloadAsync();
  return resolveWebRelativeUrl(asset.localUri ?? asset.uri);
}

/** True iff the GLB binary for `slug` is currently bundled in `ENEMY_3D_GLBS`. */
export function hasEnemy3DGlbSlug(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(ENEMY_3D_GLBS, slug) && Boolean(ENEMY_3D_GLBS[slug as Enemy3DGlbSlug]);
}

/** True iff `enemyName` resolves to a currently bundled 3D GLB (including sibling palette variants). */
export function hasEnemy3DAsset(enemyName: string): boolean {
  const profile = getEnemy3DProfile(enemyName);
  return hasEnemy3DGlbSlug(profile.glbSlug);
}

/** Returns all GLB slugs currently bundled in `ENEMY_3D_GLBS`. */
export function getAvailableEnemy3DSlugs(): Enemy3DGlbSlug[] {
  return Object.keys(ENEMY_3D_GLBS).filter((k) => Boolean(ENEMY_3D_GLBS[k as Enemy3DGlbSlug])) as Enemy3DGlbSlug[];
}

/** Returns all enemy names whose 3D GLB is currently available (including sibling palette overrides). */
export function getAvailableEnemy3DNames(): string[] {
  return ALL_ENEMY_3D_NAMES.filter((name) => hasEnemy3DAsset(name));
}

/** Resolves a bundled GLB URL by `Enemy3DGlbSlug`, or `null` if not yet built/registered. */
export async function resolveEnemy3DGlbUrlBySlug(slug: Enemy3DGlbSlug): Promise<string | null> {
  const mod = ENEMY_3D_GLBS[slug];
  if (!mod) return null;
  return resolveAssetModuleUrl(mod);
}

/** Resolves a bundled GLB URL by enemy display name, or `null` if not yet built/registered. */
export async function resolveEnemy3DGlbUrl(enemyName: string): Promise<string | null> {
  const profile = getEnemy3DProfile(enemyName);
  return resolveEnemy3DGlbUrlBySlug(profile.glbSlug);
}
