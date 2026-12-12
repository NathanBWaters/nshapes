/**
 * Shadow Bat - Tier 1 Enemy
 *
 * Effect: Laser effects divided by 3
 * Defeat Condition: Get an all-different match
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createShadowBat(): EnemyInstance {
  return composeEffects(
    {
      name: 'Radar-Flutter',
      alienSlug: 'radar-flutter',
      legacyName: 'Shadow Bat',
      icon: 'lorc/evil-bat',
      tier: 1,
      description: 'Laser effects divided by 3',
      defeatConditionText: 'Get an all-different match',
    },
    [
      {
        behavior: WeaponCounterEffect,
        config: { type: 'laser', reduction: 20 },
      },
    ],
    (stats: RoundStats) => {
      return stats.allDifferentMatches >= 1;
    }
  );
}
