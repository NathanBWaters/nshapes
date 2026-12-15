/**
 * Stone Sentinel - Tier 3 Enemy
 *
 * Effects: Iron Shell (×2 cards) + Spiny Hedgehog (-55%) + Shadow Bat (-55%)
 * Defeat Condition: Clear both triple cards
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import {
  TripleCardEffect,
  WeaponCounterEffect,
  composeEffects,
} from '../../enemyEffects';

export function createStoneSentinel(): EnemyInstance {
  return composeEffects(
    {
      name: 'Monolith-Brain',
      alienSlug: 'monolith-brain',
      legacyName: 'Stone Sentinel',
      icon: 'delapouite/golem-head',
      tier: 3,
      description: '2 armored 3-hit cards, explosion & laser effects divided by 3',
      defeatConditionText: 'Clear both triple cards',
    },
    [
      { behavior: TripleCardEffect, config: { count: 2 } },
      { behavior: WeaponCounterEffect, config: { type: 'explosion', reduction: 55 } },
      { behavior: WeaponCounterEffect, config: { type: 'laser', reduction: 55 } },
    ],
    (stats: RoundStats) => stats.tripleCardsCleared >= 2
  );
}
