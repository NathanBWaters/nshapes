/**
 * Hunting Eagle - Tier 2 Enemy
 *
 * Effects: Iron Shell + Lazy Sloth (-35% time)
 * Defeat Condition: Clear triple card with 20s+ remaining
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { TripleCardEffect, WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createHuntingEagle(): EnemyInstance {
  return composeEffects(
    {
      name: 'Talon-Dome',
      alienSlug: 'talon-dome',
      legacyName: 'Hunting Eagle',
      icon: 'delapouite/eagle-head',
      tier: 2,
      description: 'One 3-hit armored card, time gain divided by 3',
      defeatConditionText: 'Clear triple card with 20s+ remaining',
    },
    [
      { behavior: TripleCardEffect, config: { count: 1 } },
      { behavior: WeaponCounterEffect, config: { type: 'time', reduction: 35 } },
    ],
    // Note: timeRemaining is in seconds, not milliseconds
    (stats: RoundStats) =>
      stats.tripleCardsCleared >= 1 && stats.timeRemaining >= 20
  );
}
