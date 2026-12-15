/**
 * Wicked Imp - Tier 3 Enemy
 *
 * Rewrote legacy Classic "Achieve minimum" defeat condition into a native Adventure challenge.
 * Effects: Stinging Scorpion (2x) + Lazy Sloth (-55% time)
 */
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import {
  DamageMultiplierEffect,
  PointsMultiplierEffect,
  WeaponCounterEffect,
  composeEffects,
} from '../../enemyEffects';

export function createWickedImp(): EnemyInstance {
  return composeEffects(
    {
      name: 'Gamble-Imp Krax',
      alienSlug: 'gamble-imp-krax',
      legacyName: 'Wicked Imp',
      icon: 'lorc/imp',
      tier: 3,
      description: '2× damage dealt & taken, time gain divided by 3',
      defeatConditionText: 'Win with 0 hearts lost',
    },
    [
      { behavior: DamageMultiplierEffect, config: { multiplier: 2.0 } },
      { behavior: PointsMultiplierEffect, config: { multiplier: 2.0 } },
      { behavior: WeaponCounterEffect, config: { type: 'time', reduction: 55 } },
    ],
    (stats: RoundStats) => stats.totalMatches >= 1 && stats.damageReceived === 0
  );
}
