/**
 * Greedy Squirrel - Tier 1 Enemy
 *
 * Effect: Only 2 cards are replenished on match
 * Defeat Condition: Beat target score with <8 cards remaining
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { ExtraCardRemovalOnMatchEffect, composeEffects } from '../../enemyEffects';

export function createGreedySquirrel(): EnemyInstance {
  return composeEffects(
    {
      name: 'Hoard-Bot',
      alienSlug: 'hoard-bot',
      legacyName: 'Greedy Squirrel',
      icon: 'delapouite/squirrel',
      tier: 1,
      description: 'Only 2 cards are replenished on match',
      defeatConditionText: 'Beat target score with <8 cards remaining',
    },
    [
      {
        behavior: ExtraCardRemovalOnMatchEffect,
        config: { count: 1, minBoardSize: 6 },
      },
    ],
    (stats: RoundStats) => {
      return stats.currentScore >= stats.targetScore && stats.cardsRemaining < 8;
    }
  );
}
