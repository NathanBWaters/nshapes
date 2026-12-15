/**
 * Sneaky Mouse - Tier 1 Enemy
 *
 * Effect: Healing effects reduced by 15%
 * Defeat Condition: Make zero mistakes (must have at least 1 match)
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
      description: 'Healing effects divided by 3',
      defeatConditionText: 'Win with 0 mistakes',
    },
    [
      {
        behavior: WeaponCounterEffect,
        config: { type: 'healing', reduction: 15 },
      },
    ],
    (stats: RoundStats) => {
      return stats.invalidMatches === 0 && stats.totalMatches >= 1;
    }
  );
}
