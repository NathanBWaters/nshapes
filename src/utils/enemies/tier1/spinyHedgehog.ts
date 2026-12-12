/**
 * Spiny Hedgehog - Tier 1 Enemy
 *
 * Effect: Explosion effects divided by 3
 * Defeat Condition: Get 3 matches containing squiggles
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createSpinyHedgehog(): EnemyInstance {
  return composeEffects(
    {
      name: 'Puff-Burr',
      alienSlug: 'puff-burr',
      legacyName: 'Spiny Hedgehog',
      icon: 'caro-asercion/hedgehog',
      tier: 1,
      description: 'Explosion effects divided by 3',
      defeatConditionText: 'Get 3 matches containing Bolts',
    },
    [
      {
        behavior: WeaponCounterEffect,
        config: { type: 'explosion', reduction: 15 },
      },
    ],
    (stats: RoundStats) => {
      return stats.squiggleMatches >= 3;
    }
  );
}
