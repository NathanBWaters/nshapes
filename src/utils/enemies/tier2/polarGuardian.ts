/**
 * Polar Guardian - Tier 2 Enemy
 *
 * Effects: Stinging Scorpion (2x damage/points) + Shadow Bat (-40% laser)
 * Defeat Condition: Take no damage AND trigger 1 weapon effect
 */

import type { EnemyInstance, RoundStats } from '@/types/enemy';
import {
  DamageMultiplierEffect,
  PointsMultiplierEffect,
  WeaponCounterEffect,
  composeEffects,
} from '../../enemyEffects';

export function createPolarGuardian(): EnemyInstance {
  return composeEffects(
    {
      name: 'Cryo-Cortex',
      alienSlug: 'cryo-cortex',
      legacyName: 'Polar Guardian',
      icon: 'sparker/bear-face',
      tier: 2,
      description: '2× damage dealt & taken, laser effects divided by 3',
      defeatConditionText: 'Take no damage AND trigger 1 weapon effect',
    },
    [
      { behavior: DamageMultiplierEffect, config: { multiplier: 2.0 } },
      { behavior: PointsMultiplierEffect, config: { multiplier: 2.0 } },
      { behavior: WeaponCounterEffect, config: { type: 'laser', reduction: 40 } },
    ],
    (stats: RoundStats) =>
      stats.damageReceived === 0 && stats.weaponEffectsTriggered.size >= 1
  );
}
