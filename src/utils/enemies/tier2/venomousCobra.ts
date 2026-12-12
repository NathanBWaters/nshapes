/**
 * Venomous Cobra - Tier 2 Enemy
 *
 * Effects: Shifting Chameleon (15s) + Trap Weaver
 * Defeat Condition: Match 4 bombs before they explode
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { AttributeChangeEffect, BombEffect, composeEffects } from '../../enemyEffects';

export function createVenomousCobra(): EnemyInstance {
  return composeEffects(
    {
      name: 'Fang-Circuit',
      alienSlug: 'fang-circuit',
      legacyName: 'Venomous Cobra',
      icon: 'skoll/cobra',
      tier: 2,
      description: 'Attributes change every 15s, random cards get bomb timers',
      defeatConditionText: 'Match 4 bombs before they explode',
    },
    [
      { behavior: AttributeChangeEffect, config: { intervalMs: 15000 } },
      { behavior: BombEffect, config: { bombChance: 15, bombTimerMs: 10000, minBoardSize: 6 } },
    ],
    (stats: RoundStats) => stats.bombsDefused >= 4
  );
}
