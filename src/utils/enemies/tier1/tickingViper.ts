/**
 * Ticking Viper - Tier 1 Enemy
 *
 * Effect: One card has 15s countdown timer; match or lose 1HP
 * Defeat Condition: Match the countdown card in time
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { CountdownEffect, composeEffects } from '../../enemyEffects';

export function createTickingViper(): EnemyInstance {
  return composeEffects(
    {
      name: 'Viper-Clock',
      alienSlug: 'viper-clock',
      legacyName: 'Ticking Viper',
      icon: 'lorc/snake',
      tier: 1,
      description: 'One card has 15s countdown; match or lose 1 Heart',
      defeatConditionText: 'Match the countdown card in time',
    },
    [{ behavior: CountdownEffect, config: { countdownMs: 15000 } }],
    (stats: RoundStats) => stats.countdownCardsMatched >= 1
  );
}
