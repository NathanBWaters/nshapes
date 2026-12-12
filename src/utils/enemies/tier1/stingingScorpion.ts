/**
 * Stinging Scorpion - Tier 1 Enemy
 *
 * Effect: 2x damage taken, 2x points earned
 * Defeat Condition: Make no invalid matches
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { DamageMultiplierEffect, PointsMultiplierEffect, composeEffects } from '../../enemyEffects';

export function createStingingScorpion(): EnemyInstance {
  return composeEffects(
    {
      name: 'Sting-Lotus',
      alienSlug: 'sting-lotus',
      legacyName: 'Stinging Scorpion',
      icon: 'lorc/scorpion',
      tier: 1,
      description: '2× damage dealt & taken',
      defeatConditionText: 'Make no invalid matches',
    },
    [
      {
        behavior: DamageMultiplierEffect,
        config: { multiplier: 2.0 },
      },
      {
        behavior: PointsMultiplierEffect,
        config: { multiplier: 2.0 },
      },
    ],
    (stats: RoundStats) => {
      // Must have made at least 1 match AND no invalid matches
      return stats.totalMatches >= 1 && stats.invalidMatches === 0;
    }
  );
}
