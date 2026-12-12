/**
 * Sneaky Mouse - Tier 1 Enemy
 *
 * Effect: Grace effects divided by 3
 * Defeat Condition: Never use a grace (must have at least 1 match)
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createSneakyMouse(): EnemyInstance {
  return composeEffects(
    {
      name: 'Squeak-Nibbler',
      alienSlug: 'squeak-nibbler',
      legacyName: 'Sneaky Mouse',
      icon: 'lorc/mouse',
      tier: 1,
      description: 'Grace effects divided by 3',
      defeatConditionText: 'Never use a grace',
    },
    [
      {
        behavior: WeaponCounterEffect,
        config: { type: 'grace', reduction: 15 },
      },
    ],
    (stats: RoundStats) => {
      return stats.gracesUsed === 0 && stats.totalMatches >= 1;
    }
  );
}
