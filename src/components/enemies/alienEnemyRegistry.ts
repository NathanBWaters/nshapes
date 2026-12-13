import { prefetchImageSources } from '@/utils/imagePreload';
import { ALIEN_ENEMY_ASSETS } from './alienEnemyAssets';
import { ALIEN_MANIFEST_LEGACY_ALIASES, ALIEN_MANIFEST_PROFILES } from './alienEnemyProfiles';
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

export function toAlienSlug(nameOrSlug: string | null | undefined): string {
  const trimmed = nameOrSlug?.trim();
  if (!trimmed) return 'sparring-foe';
  const aliasKey = trimmed.toLowerCase();
  const mapped = SLUG_BY_ALIAS.get(aliasKey);
  if (mapped) return mapped;
  return (
    aliasKey
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'sparring-foe'
  );
}

function clampBrainTier(tier?: number): AlienBrainTier {
  if (!tier || !Number.isFinite(tier)) return 1;
  return Math.max(1, Math.min(5, Math.round(tier))) as AlienBrainTier;
}

export function registerAlienProfiles(entries: readonly AlienManifestEntryLike[]): void {
  for (const entry of entries) {
    if (!entry?.slug) continue;
    const slug = entry.slug.trim().toLowerCase();
    const layers = normalizeAlienCodeMotionLayers(entry.codeMotionLayers);
    PROFILE_BY_SLUG.set(slug, {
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
    });
    for (const key of [slug, entry.legacyKey, entry.legacyName, entry.alienName]) {
      if (key) SLUG_BY_ALIAS.set(key.trim().toLowerCase(), slug);
    }
  }
}

export function registerAlienLegacyAliases(aliases: Readonly<Record<string, string>>): void {
  for (const [alias, targetSlug] of Object.entries(aliases)) {
    if (alias && targetSlug) SLUG_BY_ALIAS.set(alias.trim().toLowerCase(), targetSlug.trim().toLowerCase());
  }
}

export function registerAlienManifest(manifest: {
  enemies: readonly AlienManifestEntryLike[];
  legacyAliases?: Readonly<Record<string, string>>;
}): void {
  registerAlienProfiles(manifest.enemies);
  if (manifest.legacyAliases) registerAlienLegacyAliases(manifest.legacyAliases);
}

export const ALL_ALIEN_MANIFEST_SLUGS: readonly string[] = ALIEN_MANIFEST_PROFILES.map((e) => e.slug);

function hydrateBuiltInAlienManifest(): void {
  registerAlienProfiles(ALIEN_MANIFEST_PROFILES);
  registerAlienLegacyAliases(ALIEN_MANIFEST_LEGACY_ALIASES);
}

export function registerAlienAssets(slugOrName: string, assets: PartialAlienPoseAssets): void {
  RUNTIME_ASSET_OVERRIDES.set(toAlienSlug(slugOrName), assets);
}

export function clearRuntimeAlienRegistryForTest(): void {
  RUNTIME_ASSET_OVERRIDES.clear();
  PROFILE_BY_SLUG.clear();
  SLUG_BY_ALIAS.clear();
  hydrateBuiltInAlienManifest();
}

hydrateBuiltInAlienManifest();

export function getAlienPoseAssets(nameOrSlug: string | null | undefined): PartialAlienPoseAssets | null {
  const slug = toAlienSlug(nameOrSlug);
  return RUNTIME_ASSET_OVERRIDES.get(slug) ?? ALIEN_ENEMY_ASSETS[slug] ?? null;
}

export function hasAlienEnemyAssets(nameOrSlug: string | null | undefined): boolean {
  const assets = getAlienPoseAssets(nameOrSlug);
  return Boolean(assets && (assets.idle || assets.closeup));
}

const DEFAULT_TIER_PRESET: Record<
  AlienBrainTier,
  { primary: string; secondary: string; layers: readonly AlienCodeMotionEffect[] }
> = {
  1: { primary: '#34D399', secondary: '#FACC15', layers: ['standee_pedestal'] },
  2: { primary: '#38BDF8', secondary: '#F472B6', layers: ['rotating_eye', 'standee_pedestal'] },
  3: { primary: '#F472B6', secondary: '#38BDF8', layers: ['brain_pulse', 'orbiting_shapes'] },
  4: { primary: '#A855F7', secondary: '#38BDF8', layers: ['orbiting_cards', 'brain_pulse'] },
  5: { primary: '#A855F7', secondary: '#FACC15', layers: ['lightning_halo', 'orbiting_cards', 'brain_pulse'] },
};

export function getAlienVisualProfile(
  nameOrSlug: string | null | undefined,
  fallbackTier: number = 1,
  isBoss = false
): AlienVisualProfile {
  const slug = toAlienSlug(nameOrSlug);
  const registered = PROFILE_BY_SLUG.get(slug);
  if (registered) return registered;

  const brainTier = clampBrainTier(isBoss ? Math.max(4, fallbackTier + 1) : fallbackTier);
  const preset = DEFAULT_TIER_PRESET[brainTier];
  return {
    slug,
    alienName: nameOrSlug ?? undefined,
    brainTier,
    accentColor: preset.primary,
    secondaryColor: preset.secondary,
    codeMotionLayers: preset.layers,
    hover: preset.layers.includes('ufo_hover_beam'),
    bakedPaperBorder: true,
  };
}

export function prefetchAlienEnemyAssets(
  nameOrSlug: string | null | undefined,
  poses: readonly AlienPoseKey[] = ALIEN_POSE_KEYS
): Promise<void> {
  const assets = getAlienPoseAssets(nameOrSlug);
  if (!assets) return Promise.resolve();
  const sources = poses.map((p) => assets[p]).filter(Boolean);
  return prefetchImageSources(sources);
}
