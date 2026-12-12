import { prefetchImageSources } from '@/utils/imagePreload';
import { ALIEN_ENEMY_ASSETS } from './alienEnemyAssets';
import {
  ALIEN_MANIFEST_LEGACY_ALIASES,
  ALIEN_MANIFEST_PROFILES,
} from './alienEnemyProfiles';
import {
  ALIEN_POSE_KEYS,
  type AlienBrainTier,
  type AlienCodeMotionEffect,
  type AlienManifestEntryLike,
  type AlienPoseKey,
  type AlienVisualProfile,
  type PartialAlienPoseAssets,
  normalizeAlienCodeMotionLayers,
} from './alienEnemyTypes';

const RUNTIME_ASSET_OVERRIDES = new Map<string, PartialAlienPoseAssets>();
const PROFILE_BY_SLUG = new Map<string, AlienVisualProfile>();
const SLUG_BY_ALIAS = new Map<string, string>();

/** Normalizes any enemy name, legacy key, or slug into a clean kebab-case alien slug. */
export function toAlienSlug(nameOrSlug: string | null | undefined): string {
  if (!nameOrSlug) return 'sparring-foe';
  const trimmed = nameOrSlug.trim();
  if (!trimmed) return 'sparring-foe';
  const aliasKey = trimmed.toLowerCase();
  const mapped = SLUG_BY_ALIAS.get(aliasKey);
  if (mapped) return mapped;
  const slug = aliasKey
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'sparring-foe';
}

function clampBrainTier(tier?: number): AlienBrainTier {
  if (!tier || !Number.isFinite(tier)) return 1;
  return Math.max(1, Math.min(5, Math.round(tier))) as AlienBrainTier;
}

/**
 * Registers one or more manifest entries (from `docs/alien-roster-manifest.json` or runtime code)
 * so lookups by `slug`, `legacyKey`, `legacyName`, or `alienName` resolve deterministically.
 */
export function registerAlienProfiles(entries: readonly AlienManifestEntryLike[]): void {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry?.slug) continue;
    const slug = entry.slug.trim().toLowerCase();
    const layers = normalizeAlienCodeMotionLayers(entry.codeMotionLayers);
    const profile: AlienVisualProfile = {
      slug,
      legacyKey: entry.legacyKey,
      legacyName: entry.legacyName,
      alienName: entry.alienName,
      brainTier: clampBrainTier(entry.brainTier),
      accentColor: entry.accentColor,
      secondaryColor: entry.secondaryColor,
      codeMotionLayers: layers,
      hover: entry.hover ?? layers.includes('ufo_hover_beam'),
      displayScale: entry.displayScale,
      displayOffsetY: entry.displayOffsetY,
      bakedPaperBorder: true,
    };
    PROFILE_BY_SLUG.set(slug, profile);
    SLUG_BY_ALIAS.set(slug, slug);
    if (entry.legacyKey) SLUG_BY_ALIAS.set(entry.legacyKey.trim().toLowerCase(), slug);
    if (entry.legacyName) SLUG_BY_ALIAS.set(entry.legacyName.trim().toLowerCase(), slug);
    if (entry.alienName) SLUG_BY_ALIAS.set(entry.alienName.trim().toLowerCase(), slug);
  }
}

/**
 * Registers `legacyAliases` map from `docs/alien-roster-manifest.json`
 * (e.g. `{ 'Rabbit': 'scout-bloop', 'Bramble Frog': 'gloop-hop' }`).
 */
export function registerAlienLegacyAliases(aliases: Readonly<Record<string, string>>): void {
  const keys = Object.keys(aliases);
  for (let i = 0; i < keys.length; i++) {
    const alias = keys[i];
    const targetSlug = aliases[alias];
    if (alias && targetSlug) {
      SLUG_BY_ALIAS.set(alias.trim().toLowerCase(), targetSlug.trim().toLowerCase());
    }
  }
}

/**
 * Convenience loader for `docs/alien-roster-manifest.json` registering both
 * `enemies` visual profiles and `legacyAliases` in a single call.
 */
export function registerAlienManifest(manifest: {
  enemies: readonly AlienManifestEntryLike[];
  legacyAliases?: Readonly<Record<string, string>>;
}): void {
  registerAlienProfiles(manifest.enemies);
  if (manifest.legacyAliases) {
    registerAlienLegacyAliases(manifest.legacyAliases);
  }
}

/** Canonical list of all 78 alien slugs loaded from the manifest. */
export const ALL_ALIEN_MANIFEST_SLUGS: readonly string[] = ALIEN_MANIFEST_PROFILES.map(
  (entry) => entry.slug
);

function hydrateBuiltInAlienManifest(): void {
  registerAlienProfiles(ALIEN_MANIFEST_PROFILES);
  registerAlienLegacyAliases(ALIEN_MANIFEST_LEGACY_ALIASES);
}

/**
 * Registers runtime pose asset overrides (useful for dynamic pilots, storybook previews,
 * and unit tests without mutating the auto-generated `alienEnemyAssets.ts` module).
 */
export function registerAlienAssets(
  slugOrName: string,
  assets: PartialAlienPoseAssets
): void {
  const slug = toAlienSlug(slugOrName);
  RUNTIME_ASSET_OVERRIDES.set(slug, assets);
}

/** Clears runtime-only overrides and restores the built-in 78-alien manifest profiles (for tests). */
export function clearRuntimeAlienRegistryForTest(): void {
  RUNTIME_ASSET_OVERRIDES.clear();
  PROFILE_BY_SLUG.clear();
  SLUG_BY_ALIAS.clear();
  hydrateBuiltInAlienManifest();
}

// Auto-populate all 78 aliens + legacyAliases from `docs/alien-roster-manifest.json` at load time.
hydrateBuiltInAlienManifest();

/** Resolves the static or runtime pose bundle for an alien enemy slug or name (`null` if not yet generated). */
export function getAlienPoseAssets(
  nameOrSlug: string | null | undefined
): PartialAlienPoseAssets | null {
  const slug = toAlienSlug(nameOrSlug);
  const override = RUNTIME_ASSET_OVERRIDES.get(slug);
  if (override) return override;
  const generated = ALIEN_ENEMY_ASSETS[slug];
  if (generated) return generated;
  return null;
}

/** True when at least an `idle` or `closeup` WebP asset is registered for this alien enemy. */
export function hasAlienEnemyAssets(nameOrSlug: string | null | undefined): boolean {
  const assets = getAlienPoseAssets(nameOrSlug);
  return Boolean(assets && (assets.idle || assets.closeup));
}

const DEFAULT_LAYERS_BY_TIER: Record<AlienBrainTier, readonly AlienCodeMotionEffect[]> = {
  1: ['standee_pedestal'],
  2: ['rotating_eye', 'standee_pedestal'],
  3: ['brain_pulse', 'orbiting_shapes'],
  4: ['orbiting_cards', 'brain_pulse'],
  5: ['lightning_halo', 'orbiting_cards', 'brain_pulse'],
};

const DEFAULT_ACCENTS_BY_TIER: Record<AlienBrainTier, { primary: string; secondary: string }> = {
  1: { primary: '#34D399', secondary: '#FACC15' },
  2: { primary: '#38BDF8', secondary: '#F472B6' },
  3: { primary: '#F472B6', secondary: '#38BDF8' },
  4: { primary: '#A855F7', secondary: '#38BDF8' },
  5: { primary: '#A855F7', secondary: '#FACC15' },
};

/**
 * Resolves the `AlienVisualProfile` for an alien enemy, falling back to tasteful
 * brain-tier defaults when the enemy hasn't been registered from the manifest yet.
 */
export function getAlienVisualProfile(
  nameOrSlug: string | null | undefined,
  fallbackTier: number = 1,
  isBoss = false
): AlienVisualProfile {
  const slug = toAlienSlug(nameOrSlug);
  const registered = PROFILE_BY_SLUG.get(slug);
  if (registered) return registered;

  const brainTier = clampBrainTier(isBoss ? Math.max(4, fallbackTier + 1) : fallbackTier);
  const accents = DEFAULT_ACCENTS_BY_TIER[brainTier];
  const layers = DEFAULT_LAYERS_BY_TIER[brainTier];
  return {
    slug,
    alienName: nameOrSlug ?? undefined,
    brainTier,
    accentColor: accents.primary,
    secondaryColor: accents.secondary,
    codeMotionLayers: layers,
    hover: layers.includes('ufo_hover_beam'),
    bakedPaperBorder: true,
  };
}

/**
 * Pre-decodes all 6 poses (or a requested subset) for an alien enemy so swapping
 * from `idle.webp` → `hit_heavy.webp` → `defeated.webp` mid-combat is frame-1 instant.
 */
export function prefetchAlienEnemyAssets(
  nameOrSlug: string | null | undefined,
  poses: readonly AlienPoseKey[] = ALIEN_POSE_KEYS
): Promise<void> {
  const assets = getAlienPoseAssets(nameOrSlug);
  if (!assets) return Promise.resolve();
  const sources = [];
  for (let i = 0; i < poses.length; i++) {
    const src = assets[poses[i]];
    if (src) sources.push(src);
  }
  return prefetchImageSources(sources);
}
