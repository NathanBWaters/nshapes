/**
 * Burrowing Mole - Tier 1 Enemy
 *
 * Effect: Removes 1 random card every 20s
 * Defeat Condition: Match all 3 shapes at least once
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { CardRemovalEffect, composeEffects } from '../../enemyEffects';

export function createBurrowingMole(): EnemyInstance {
  return composeEffects(
    {
      name: 'Tunnel-Bore',
      alienSlug: 'tunnel-bore',
      legacyName: 'Burrowing Mole',
      icon: 'caro-asercion/mole',
      tier: 1,
      description: 'Removes 1 random card every 20s',
      defeatConditionText: 'Match all 3 shapes at least once',
    },
    [
      {
        behavior: CardRemovalEffect,
        config: { intervalMs: 20000, minBoardSize: 6 },
      },
    ],
    (stats: RoundStats) => {
      return stats.shapesMatched.size >= 3;
    }
  );
}
