/**
 * Enemy Factory
 *
 * Creates enemy instances using a registry pattern.
 * Each call to createEnemy() returns a fresh instance with reset internal state.
 * Preserves full backward compatibility via `LEGACY_ENEMY_ALIASES` so saved runs,
 * replays, and legacy animal-name lookups resolve cleanly to their Alien Invasion counterparts.
 */

import type { PlayerStats } from '@/types';
import type { EnemyInstance } from '@/types/enemy';
import { shuffleArray } from './gameUtils';
import { createDummyEnemy, WEAPON_COUNTERS, applyWeaponCounter } from './enemyEffects';
import { ENEMY_CREATORS } from './enemies';
import {
  ALIEN_ROSTER,
  LEGACY_TO_ALIEN_NAME,
  resolveAlienSlug,
  resolveCanonicalEnemyName,
} from './alienRoster';

/**
 * Backward-compatible alias map from legacy pre-invasion animal names & manifest slugs
 * to canonical Alien Invasion enemy names (e.g. `'Iron Shell' -> 'Commander Clank-Dome'`,
 * `'The Hydra' -> 'Nebula Tri-Hydra'`, `'Dozy Bunny' -> 'Scout Bloop'`).
 */
export const LEGACY_ENEMY_ALIASES: Readonly<Record<string, string>> = (() => {
  const out: Record<string, string> = { ...LEGACY_TO_ALIEN_NAME };
  for (const entry of ALIEN_ROSTER) {
    if (entry.slug !== entry.alienName) {
      out[entry.slug] = entry.alienName;
    }
  }
  return out;
})();

const ENEMY_REGISTRY: Record<string, { create: (rng?: () => number) => EnemyInstance; tier: EnemyInstance['tier'] }> = {};
for (const create of ENEMY_CREATORS) {
  const { name, tier } = create();
  ENEMY_REGISTRY[name] = { create, tier };
}

/** Resolve any canonical alien name, legacy animal name, or alien slug to its registered enemy key. */
export function resolveEnemyRegistryName(name: string): string {
  if (!name) return name;
  if (name in ENEMY_REGISTRY) return name;
  const aliased = LEGACY_ENEMY_ALIASES[name];
  if (aliased && aliased in ENEMY_REGISTRY) return aliased;
  const canonical = resolveCanonicalEnemyName(name);
  if (canonical in ENEMY_REGISTRY) return canonical;
  return name;
}

/**
 * Create an enemy instance by canonical Alien name, legacy animal alias, or alien slug.
 * Each call returns a FRESH instance with reset internal state and canonical `alienSlug`.
 *
 * @param name - The enemy name, legacy alias, or alien slug to create
 * @param rng - Optional deterministic RNG stream for creation-time rolls
 * @returns A fresh EnemyInstance, or DummyEnemy if name not found
 */
export function createEnemy(name: string, rng?: () => number): EnemyInstance {
  const resolved = resolveEnemyRegistryName(name);
  const entry = ENEMY_REGISTRY[resolved];
  if (!entry) {
    console.warn(`Unknown enemy: ${name}, using dummy`);
    return createDummyEnemy();
  }
  const instance = entry.create(rng);
  if (instance.alienSlug) return instance;
  const slug = resolveAlienSlug(instance.name);
  return slug ? { ...instance, alienSlug: slug } : instance;
}

/**
 * Get a list of all registered canonical Alien enemy names.
 */
export function getEnemyNames(): string[] {
  return Object.keys(ENEMY_REGISTRY);
}

/**
 * Get all enemies of a specific tier.
 *
 * @param tier - The tier to filter by (1-4)
 * @returns Array of canonical enemy names in that tier
 */
export function getEnemiesByTier(tier: 1 | 2 | 3 | 4): string[] {
  return Object.entries(ENEMY_REGISTRY)
    .filter(([, entry]) => entry.tier === tier)
    .map(([name]) => name);
}

/**
 * Get random enemies for selection screen.
 * Returns fresh instances, not references.
 *
 * @param tier - Which tier to pull from
 * @param count - How many to return (default 3)
 * @param exclude - Enemy names (canonical or legacy aliases) to exclude from selection
 * @returns Array of fresh EnemyInstance objects
 */
export function getRandomEnemies(tier: 1 | 2 | 3 | 4, count: number = 3, exclude: string[] = []): EnemyInstance[] {
  const tierEnemyNames = getEnemiesByTier(tier);
  const excludedResolved = new Set(exclude.map(resolveEnemyRegistryName));

  // Filter out excluded enemies (already defeated)
  const availableNames = tierEnemyNames.filter(name => !excludedResolved.has(name));

  if (availableNames.length === 0) {
    // No enemies available for this tier, return dummy enemies
    return Array(count).fill(null).map(() => createDummyEnemy());
  }

  // Shuffle and take requested count
  const shuffled = shuffleArray(availableNames);
  const selectedNames = shuffled.slice(0, Math.min(count, shuffled.length));

  // Create fresh instances
  return selectedNames.map(name => createEnemy(name));
}

/**
 * Check if an enemy (canonical Alien name, legacy alias, or alien slug) is registered.
 *
 * @param name - The enemy name or legacy alias to check
 * @returns true if the enemy exists in the registry
 */
export function isEnemyRegistered(name: string): boolean {
  if (!name) return false;
  return resolveEnemyRegistryName(name) in ENEMY_REGISTRY;
}

/**
 * Apply enemy stat modifiers to player stats.
 * Reduces weapon chances based on enemy counter effects.
 *
 * @param baseStats - The base player stats from calculatePlayerTotalStats
 * @param enemy - The active enemy instance (or null/undefined for no enemy)
 * @returns Modified player stats with enemy reductions applied
 */
export function applyEnemyStatModifiers(
  baseStats: PlayerStats,
  enemy: EnemyInstance | null | undefined
): PlayerStats {
  if (!enemy) {
    return baseStats;
  }

  const modifiers = enemy.getStatModifiers();
  const modifiedStats = { ...baseStats };

  for (const { modifier, stat } of Object.values(WEAPON_COUNTERS)) {
    const reduction = modifiers[modifier];
    if (reduction && modifiedStats[stat] !== undefined) {
      modifiedStats[stat] = applyWeaponCounter(modifiedStats[stat], reduction);
    }
  }

  return modifiedStats;
}
