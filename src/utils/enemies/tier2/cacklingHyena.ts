/**
 * Cackling Hyena - Tier 2 Enemy
 *
 * Effects: Thieving Raven (-3s) + Sneaky Mouse (-35% healing)
 * Defeat Condition: Match 6 times with 0 mistakes
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import { TimeStealEffect, WeaponCounterEffect, composeEffects } from '../../enemyEffects';

export function createCacklingHyena(): EnemyInstance {
  return composeEffects(
    {
      name: 'Static-Cackler',
      alienSlug: 'static-cackler',
      legacyName: 'Cackling Hyena',
      icon: 'caro-asercion/hyena-head',
      tier: 2,
      description: '−3s per match, healing divided by 3',
      defeatConditionText: 'Match 6 times with 0 mistakes',
    },
    [
      { behavior: TimeStealEffect, config: { amount: 3 } },
      { behavior: WeaponCounterEffect, config: { type: 'healing', reduction: 35 } },
    ],
    (stats: RoundStats) => stats.totalMatches >= 6 && stats.invalidMatches === 0
  );
}
